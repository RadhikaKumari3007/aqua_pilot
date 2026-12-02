"""SQLite persistence for complaints, engineers, work orders, field checkpoints, photos, blockers, and notifications."""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

from app.core.auth import hash_password, verify_password
from app.core.config import settings
from app.schemas.complaints import (
    AuthorityNotification,
    BlockerReason,
    ComplaintIssueType,
    ComplaintPriority,
    ComplaintRecord,
    ComplaintStatus,
    EngineerAvailability,
    EngineerCreateRequest,
    EngineerNotification,
    EngineerRecord,
    EngineerUpdateRequest,
    IdentifiedIssueType,
    PhotoCategory,
    PublicComplaintTrackingResponse,
    PublicTimelineEvent,
    PublicTrackingStatus,
    WorkOrderAssignRequest,
    WorkOrderBlockerRecord,
    WorkOrderPhotoRecord,
    WorkOrderRecord,
)

DEFAULT_ENGINEER_PASSWORD = "aquapilot-eng"


def compute_priority_recommendation(
    issue_type: ComplaintIssueType,
    description: str,
    location_text: str,
    latitude: float | None = None,
    longitude: float | None = None,
) -> tuple[ComplaintPriority, str]:
    """Generate a rule-based advisory priority suggestion from citizen inputs."""
    desc_lower = description.lower()
    loc_lower = location_text.lower()
    combined = f"{desc_lower} {loc_lower}"

    urgent_keywords = (
        "gushing",
        "flood",
        "flooding",
        "road submerged",
        "heavy leak",
        "major",
        "hospital",
        "school",
        "broken",
        "rupture",
    )
    has_urgent_cue = any(k in combined for k in urgent_keywords)
    has_location_detail = bool(location_text.strip()) or (
        latitude is not None and longitude is not None
    )

    if issue_type == "Suspected pipe burst":
        if has_urgent_cue:
            return (
                "Critical",
                "Suggested Critical: report selects 'Suspected pipe burst' with severe leakage/impact cues. Requires authority review; not a confirmed engineering burst diagnosis.",
            )
        return (
            "High",
            "Suggested High: report selects 'Suspected pipe burst'. Advisory triage only — verify location details before field action.",
        )

    if issue_type in ("Water pipeline leakage", "Water overflow"):
        if has_urgent_cue:
            return (
                "High",
                f"Suggested High: '{issue_type}' description indicates potentially serious flow or surface overflow.",
            )
        return (
            "Medium",
            f"Suggested Medium: '{issue_type}' reported"
            + (" with location reference." if has_location_detail else "; limited location detail."),
        )

    if issue_type == "Low water supply":
        if any(k in combined for k in ("hospital", "school", "no water", "days")):
            return (
                "High",
                "Suggested High: prolonged outage or sensitive area cue mentioned in description.",
            )
        return (
            "Low",
            "Suggested Low: supply pressure complaint without active surface leakage or overflow cues.",
        )

    return (
        "Medium" if has_location_detail else "Low",
        "Suggested triage priority based on 'Other' issue category and description length.",
    )


class ComplaintStore:
    """Persist and manage complaints, engineers, work orders, checkpoints, blockers, and notifications."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path or settings.database_path)

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS citizen_complaints (
                tracking_id TEXT PRIMARY KEY,
                issue_type TEXT NOT NULL,
                location_text TEXT NOT NULL,
                latitude REAL,
                longitude REAL,
                description TEXT NOT NULL,
                contact_number TEXT,
                has_photo INTEGER NOT NULL DEFAULT 0,
                photo_filename TEXT,
                status TEXT NOT NULL,
                priority TEXT,
                recommended_priority TEXT,
                recommendation_reason TEXT,
                authority_notes TEXT,
                work_order_id TEXT,
                assigned_engineer_id TEXT,
                assigned_engineer_name TEXT,
                assigned_at_utc TEXT,
                created_at_utc TEXT NOT NULL,
                updated_at_utc TEXT NOT NULL
            )
            """
        )
        comp_cols = {
            r["name"]
            for r in conn.execute("PRAGMA table_info(citizen_complaints)").fetchall()
        }
        for col_name, col_def in (
            ("priority", "TEXT"),
            ("recommended_priority", "TEXT"),
            ("recommendation_reason", "TEXT"),
            ("authority_notes", "TEXT"),
            ("work_order_id", "TEXT"),
            ("assigned_engineer_id", "TEXT"),
            ("assigned_engineer_name", "TEXT"),
            ("assigned_at_utc", "TEXT"),
        ):
            if col_name not in comp_cols:
                conn.execute(f"ALTER TABLE citizen_complaints ADD COLUMN {col_name} {col_def}")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS engineers (
                engineer_id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                contact_number TEXT NOT NULL,
                specialisation TEXT NOT NULL,
                working_zone TEXT NOT NULL,
                availability TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                password_hash TEXT NOT NULL DEFAULT '',
                created_at_utc TEXT NOT NULL,
                updated_at_utc TEXT NOT NULL
            )
            """
        )
        eng_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(engineers)").fetchall()
        }
        if "password_hash" not in eng_cols:
            conn.execute("ALTER TABLE engineers ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''")

        wo_ddl_row = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='work_orders'"
        ).fetchone()
        if wo_ddl_row and "complaint_tracking_id TEXT NOT NULL UNIQUE" in (wo_ddl_row["sql"] or ""):
            conn.execute("PRAGMA foreign_keys = OFF")
            conn.execute(
                """
                CREATE TABLE work_orders_new (
                    work_order_id TEXT PRIMARY KEY,
                    complaint_tracking_id TEXT NOT NULL,
                    engineer_id TEXT NOT NULL,
                    engineer_name TEXT NOT NULL,
                    engineer_specialisation TEXT NOT NULL,
                    engineer_zone TEXT NOT NULL,
                    priority TEXT NOT NULL,
                    instructions TEXT NOT NULL,
                    deadline_utc TEXT NOT NULL,
                    assigned_at_utc TEXT NOT NULL,
                    assigned_by TEXT NOT NULL,
                    status TEXT NOT NULL,
                    accepted_at_utc TEXT,
                    declined_at_utc TEXT,
                    decline_reason TEXT,
                    decline_explanation TEXT,
                    FOREIGN KEY (complaint_tracking_id) REFERENCES citizen_complaints(tracking_id),
                    FOREIGN KEY (engineer_id) REFERENCES engineers(engineer_id)
                )
                """
            )
            conn.execute(
                """
                INSERT INTO work_orders_new (
                    work_order_id, complaint_tracking_id, engineer_id, engineer_name,
                    engineer_specialisation, engineer_zone, priority, instructions,
                    deadline_utc, assigned_at_utc, assigned_by, status
                )
                SELECT work_order_id, complaint_tracking_id, engineer_id, engineer_name,
                    engineer_specialisation, engineer_zone, priority, instructions,
                    deadline_utc, assigned_at_utc, assigned_by, status
                FROM work_orders
                """
            )
            conn.execute("DROP TABLE work_orders")
            conn.execute("ALTER TABLE work_orders_new RENAME TO work_orders")
            conn.execute("PRAGMA foreign_keys = ON")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS work_orders (
                work_order_id TEXT PRIMARY KEY,
                complaint_tracking_id TEXT NOT NULL,
                engineer_id TEXT NOT NULL,
                engineer_name TEXT NOT NULL,
                engineer_specialisation TEXT NOT NULL,
                engineer_zone TEXT NOT NULL,
                priority TEXT NOT NULL,
                instructions TEXT NOT NULL,
                deadline_utc TEXT NOT NULL,
                assigned_at_utc TEXT NOT NULL,
                assigned_by TEXT NOT NULL,
                status TEXT NOT NULL,
                accepted_at_utc TEXT,
                declined_at_utc TEXT,
                decline_reason TEXT,
                decline_explanation TEXT,
                en_route_at_utc TEXT,
                arrived_at_utc TEXT,
                arrival_latitude REAL,
                arrival_longitude REAL,
                inspection_started_at_utc TEXT,
                inspection_observations TEXT,
                inspection_saved_at_utc TEXT,
                identified_issue TEXT,
                findings_submitted_at_utc TEXT,
                repair_authorisation_status TEXT NOT NULL DEFAULT 'Pending',
                repair_authorised_at_utc TEXT,
                repair_authorised_by TEXT,
                repair_started_at_utc TEXT,
                repair_description TEXT,
                materials_used TEXT,
                repair_submitted_at_utc TEXT,
                awaiting_verification_at_utc TEXT,
                verified_by TEXT,
                verified_at_utc TEXT,
                verification_review_note TEXT,
                verification_reviewed_by TEXT,
                verification_reviewed_at_utc TEXT,
                rework_reason TEXT,
                rework_requested_by TEXT,
                rework_requested_at_utc TEXT,
                FOREIGN KEY (complaint_tracking_id) REFERENCES citizen_complaints(tracking_id),
                FOREIGN KEY (engineer_id) REFERENCES engineers(engineer_id)
            )
            """
        )
        wo_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(work_orders)").fetchall()
        }
        for col_name, col_def in (
            ("accepted_at_utc", "TEXT"),
            ("declined_at_utc", "TEXT"),
            ("decline_reason", "TEXT"),
            ("decline_explanation", "TEXT"),
            ("en_route_at_utc", "TEXT"),
            ("arrived_at_utc", "TEXT"),
            ("arrival_latitude", "REAL"),
            ("arrival_longitude", "REAL"),
            ("inspection_started_at_utc", "TEXT"),
            ("inspection_observations", "TEXT"),
            ("inspection_saved_at_utc", "TEXT"),
            ("identified_issue", "TEXT"),
            ("findings_submitted_at_utc", "TEXT"),
            ("repair_authorisation_status", "TEXT NOT NULL DEFAULT 'Pending'"),
            ("repair_authorised_at_utc", "TEXT"),
            ("repair_authorised_by", "TEXT"),
            ("repair_started_at_utc", "TEXT"),
            ("repair_description", "TEXT"),
            ("materials_used", "TEXT"),
            ("repair_submitted_at_utc", "TEXT"),
            ("awaiting_verification_at_utc", "TEXT"),
            ("verified_by", "TEXT"),
            ("verified_at_utc", "TEXT"),
            ("verification_review_note", "TEXT"),
            ("verification_reviewed_by", "TEXT"),
            ("verification_reviewed_at_utc", "TEXT"),
            ("rework_reason", "TEXT"),
            ("rework_requested_by", "TEXT"),
            ("rework_requested_at_utc", "TEXT"),
        ):
            if col_name not in wo_cols:
                conn.execute(f"ALTER TABLE work_orders ADD COLUMN {col_name} {col_def}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_active_wo_per_complaint
            ON work_orders(complaint_tracking_id)
            WHERE status NOT IN ('Declined', 'Cancelled')
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS work_order_photos (
                photo_id TEXT PRIMARY KEY,
                work_order_id TEXT NOT NULL,
                category TEXT NOT NULL,
                filename TEXT NOT NULL,
                uploaded_by TEXT NOT NULL,
                uploaded_at_utc TEXT NOT NULL,
                FOREIGN KEY (work_order_id) REFERENCES work_orders(work_order_id)
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS work_order_blockers (
                blocker_id TEXT PRIMARY KEY,
                work_order_id TEXT NOT NULL,
                complaint_tracking_id TEXT NOT NULL,
                engineer_id TEXT NOT NULL,
                engineer_name TEXT NOT NULL,
                reason TEXT NOT NULL,
                note TEXT,
                photo_id TEXT,
                created_at_utc TEXT NOT NULL,
                FOREIGN KEY (work_order_id) REFERENCES work_orders(work_order_id)
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS authority_notifications (
                notification_id TEXT PRIMARY KEY,
                event_type TEXT NOT NULL,
                work_order_id TEXT NOT NULL,
                complaint_tracking_id TEXT NOT NULL,
                engineer_id TEXT NOT NULL,
                engineer_name TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at_utc TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS engineer_notifications (
                notification_id TEXT PRIMARY KEY,
                engineer_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                work_order_id TEXT NOT NULL,
                complaint_tracking_id TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at_utc TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS complaint_timeline_events (
                event_id TEXT PRIMARY KEY,
                complaint_tracking_id TEXT NOT NULL,
                event_key TEXT NOT NULL,
                public_title TEXT NOT NULL,
                public_detail TEXT NOT NULL,
                created_at_utc TEXT NOT NULL,
                FOREIGN KEY (complaint_tracking_id) REFERENCES citizen_complaints(tracking_id)
            )
            """
        )

        conn.commit()
        return conn

    @staticmethod
    def _row_to_complaint(
        row: sqlite3.Row, work_order_status: str | None = None
    ) -> ComplaintRecord:
        rec_prio = row["recommended_priority"]
        rec_reason = row["recommendation_reason"]
        if not rec_prio or not rec_reason:
            rec_prio, rec_reason = compute_priority_recommendation(
                row["issue_type"],
                row["description"],
                row["location_text"],
                row["latitude"],
                row["longitude"],
            )
        return ComplaintRecord(
            tracking_id=row["tracking_id"],
            issue_type=row["issue_type"],
            location_text=row["location_text"],
            latitude=row["latitude"],
            longitude=row["longitude"],
            description=row["description"],
            contact_number=row["contact_number"],
            has_photo=bool(row["has_photo"]),
            photo_filename=row["photo_filename"],
            status=row["status"],
            priority=row["priority"],
            recommended_priority=rec_prio,
            recommendation_reason=rec_reason,
            authority_notes=row["authority_notes"],
            work_order_id=row["work_order_id"],
            work_order_status=work_order_status,  # type: ignore[arg-type]
            assigned_engineer_id=row["assigned_engineer_id"],
            assigned_engineer_name=row["assigned_engineer_name"],
            assigned_at_utc=row["assigned_at_utc"],
            created_at_utc=row["created_at_utc"],
            updated_at_utc=row["updated_at_utc"],
        )

    @staticmethod
    def _row_to_engineer(row: sqlite3.Row, workload: int) -> EngineerRecord:
        return EngineerRecord(
            engineer_id=row["engineer_id"],
            full_name=row["full_name"],
            contact_number=row["contact_number"],
            specialisation=row["specialisation"],
            working_zone=row["working_zone"],
            availability=row["availability"],
            is_active=bool(row["is_active"]),
            active_workload=workload,
            created_at_utc=row["created_at_utc"],
            updated_at_utc=row["updated_at_utc"],
        )

    @staticmethod
    def _load_photos_and_blockers(
        conn: sqlite3.Connection, wo_ids: list[str]
    ) -> tuple[dict[str, list[WorkOrderPhotoRecord]], dict[str, list[WorkOrderBlockerRecord]]]:
        photos_map: dict[str, list[WorkOrderPhotoRecord]] = {wid: [] for wid in wo_ids}
        blockers_map: dict[str, list[WorkOrderBlockerRecord]] = {wid: [] for wid in wo_ids}
        if not wo_ids:
            return photos_map, blockers_map

        placeholders = ",".join("?" for _ in wo_ids)
        photo_rows = conn.execute(
            f"SELECT * FROM work_order_photos WHERE work_order_id IN ({placeholders}) ORDER BY uploaded_at_utc ASC",
            wo_ids,
        ).fetchall()
        for r in photo_rows:
            photos_map[r["work_order_id"]].append(
                WorkOrderPhotoRecord(
                    photo_id=r["photo_id"],
                    work_order_id=r["work_order_id"],
                    category=r["category"],
                    filename=r["filename"],
                    uploaded_by=r["uploaded_by"],
                    uploaded_at_utc=r["uploaded_at_utc"],
                )
            )

        blocker_rows = conn.execute(
            f"SELECT * FROM work_order_blockers WHERE work_order_id IN ({placeholders}) ORDER BY created_at_utc DESC",
            wo_ids,
        ).fetchall()
        for r in blocker_rows:
            blockers_map[r["work_order_id"]].append(
                WorkOrderBlockerRecord(
                    blocker_id=r["blocker_id"],
                    work_order_id=r["work_order_id"],
                    complaint_tracking_id=r["complaint_tracking_id"],
                    engineer_id=r["engineer_id"],
                    engineer_name=r["engineer_name"],
                    reason=r["reason"],
                    note=r["note"],
                    photo_id=r["photo_id"],
                    created_at_utc=r["created_at_utc"],
                )
            )
        return photos_map, blockers_map

    @staticmethod
    def _row_to_work_order(
        row: sqlite3.Row,
        photos: list[WorkOrderPhotoRecord] | None = None,
        blockers: list[WorkOrderBlockerRecord] | None = None,
    ) -> WorkOrderRecord:
        keys = row.keys()
        return WorkOrderRecord(
            work_order_id=row["work_order_id"],
            complaint_tracking_id=row["complaint_tracking_id"],
            engineer_id=row["engineer_id"],
            engineer_name=row["engineer_name"],
            engineer_specialisation=row["engineer_specialisation"],
            engineer_zone=row["engineer_zone"],
            priority=row["priority"],
            instructions=row["instructions"],
            deadline_utc=row["deadline_utc"],
            assigned_at_utc=row["assigned_at_utc"],
            assigned_by=row["assigned_by"],
            status=row["status"],
            accepted_at_utc=row["accepted_at_utc"],
            declined_at_utc=row["declined_at_utc"],
            decline_reason=row["decline_reason"],
            decline_explanation=row["decline_explanation"],
            en_route_at_utc=row["en_route_at_utc"],
            arrived_at_utc=row["arrived_at_utc"],
            arrival_latitude=row["arrival_latitude"],
            arrival_longitude=row["arrival_longitude"],
            inspection_started_at_utc=row["inspection_started_at_utc"],
            inspection_observations=row["inspection_observations"],
            inspection_saved_at_utc=row["inspection_saved_at_utc"],
            identified_issue=row["identified_issue"],
            findings_submitted_at_utc=row["findings_submitted_at_utc"],
            repair_authorisation_status=row["repair_authorisation_status"] or "Pending",
            repair_authorised_at_utc=row["repair_authorised_at_utc"],
            repair_authorised_by=row["repair_authorised_by"],
            repair_started_at_utc=row["repair_started_at_utc"],
            repair_description=row["repair_description"],
            materials_used=row["materials_used"],
            repair_submitted_at_utc=row["repair_submitted_at_utc"],
            awaiting_verification_at_utc=row["awaiting_verification_at_utc"],
            verified_by=row["verified_by"],
            verified_at_utc=row["verified_at_utc"],
            verification_review_note=row["verification_review_note"],
            verification_reviewed_by=row["verification_reviewed_by"],
            verification_reviewed_at_utc=row["verification_reviewed_at_utc"],
            rework_reason=row["rework_reason"],
            rework_requested_by=row["rework_requested_by"],
            rework_requested_at_utc=row["rework_requested_at_utc"],
            photos=photos or [],
            blockers=blockers or [],
            issue_type=row["issue_type"] if "issue_type" in keys else None,
            location_text=row["location_text"] if "location_text" in keys else None,
            latitude=row["latitude"] if "latitude" in keys else None,
            longitude=row["longitude"] if "longitude" in keys else None,
            complaint_description=(
                row["complaint_description"] if "complaint_description" in keys else None
            ),
            has_photo=bool(row["has_photo"]) if "has_photo" in keys else False,
        )

    # --- Complaints ---

    def create(self, record: ComplaintRecord) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO citizen_complaints (
                    tracking_id, issue_type, location_text, latitude, longitude,
                    description, contact_number, has_photo, photo_filename,
                    status, priority, recommended_priority, recommendation_reason,
                    authority_notes, work_order_id, assigned_engineer_id,
                    assigned_engineer_name, assigned_at_utc, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record.tracking_id,
                    record.issue_type,
                    record.location_text,
                    record.latitude,
                    record.longitude,
                    record.description,
                    record.contact_number,
                    1 if record.has_photo else 0,
                    record.photo_filename,
                    record.status,
                    record.priority,
                    record.recommended_priority,
                    record.recommendation_reason,
                    record.authority_notes,
                    record.work_order_id,
                    record.assigned_engineer_id,
                    record.assigned_engineer_name,
                    record.assigned_at_utc,
                    record.created_at_utc,
                    record.updated_at_utc,
                ),
            )
            self._record_timeline_event(
                conn,
                tracking_id=record.tracking_id,
                event_key="COMPLAINT_RECEIVED",
                public_title="Complaint received",
                public_detail="Your water-issue report has been logged for municipal review.",
                created_at_utc=record.created_at_utc,
            )
            conn.commit()

    def get_by_tracking_id(self, tracking_id: str) -> ComplaintRecord | None:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT c.*, w.status AS wo_status
                FROM citizen_complaints c
                LEFT JOIN work_orders w ON c.work_order_id = w.work_order_id
                WHERE UPPER(c.tracking_id) = UPPER(?)
                """,
                (tracking_id.strip(),),
            ).fetchone()
        return self._row_to_complaint(row, row["wo_status"]) if row else None

    def list_all(self) -> list[ComplaintRecord]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT c.*, w.status AS wo_status
                FROM citizen_complaints c
                LEFT JOIN work_orders w ON c.work_order_id = w.work_order_id
                ORDER BY c.created_at_utc DESC
                """
            ).fetchall()
        return [self._row_to_complaint(r, r["wo_status"]) for r in rows]

    def update_authority_fields(
        self,
        tracking_id: str,
        *,
        priority: ComplaintPriority | None = None,
        status: ComplaintStatus | None = None,
        authority_notes: str | None = None,
    ) -> ComplaintRecord | None:
        existing = self.get_by_tracking_id(tracking_id)
        if not existing:
            return None

        next_priority = priority if priority is not None else existing.priority
        next_status = status if status is not None else existing.status
        next_notes = (
            authority_notes.strip()
            if authority_notes is not None
            else existing.authority_notes
        )
        now_iso = datetime.now(timezone.utc).isoformat()

        with self._connect() as conn:
            conn.execute(
                """
                UPDATE citizen_complaints
                SET priority = ?, status = ?, authority_notes = ?, updated_at_utc = ?
                WHERE UPPER(tracking_id) = UPPER(?)
                """,
                (next_priority, next_status, next_notes, now_iso, tracking_id.strip()),
            )
            if status == "Under Review" and existing.status != "Under Review":
                self._record_timeline_event(
                    conn,
                    tracking_id=existing.tracking_id,
                    event_key="AUTHORITY_REVIEW",
                    public_title="Authority reviewed the complaint",
                    public_detail="Your complaint is under municipal authority review.",
                    created_at_utc=now_iso,
                )
            conn.commit()

        return self.get_by_tracking_id(tracking_id)

    # --- Engineers ---

    def _workload_map(self, conn: sqlite3.Connection) -> dict[str, int]:
        rows = conn.execute(
            """
            SELECT engineer_id, COUNT(*) AS cnt
            FROM work_orders
            WHERE status NOT IN ('Declined', 'Resolved', 'Completed', 'Cancelled')
            GROUP BY engineer_id
            """
        ).fetchall()
        return {r["engineer_id"]: int(r["cnt"]) for r in rows}

    def list_engineers(self) -> list[EngineerRecord]:
        with self._connect() as conn:
            wmap = self._workload_map(conn)
            rows = conn.execute(
                "SELECT * FROM engineers ORDER BY is_active DESC, created_at_utc ASC"
            ).fetchall()
        return [self._row_to_engineer(r, wmap.get(r["engineer_id"], 0)) for r in rows]

    def get_engineer(self, engineer_id: str) -> EngineerRecord | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM engineers WHERE UPPER(engineer_id) = UPPER(?)",
                (engineer_id.strip(),),
            ).fetchone()
            if not row:
                return None
            wmap = self._workload_map(conn)
        return self._row_to_engineer(row, wmap.get(row["engineer_id"], 0))

    def authenticate_engineer(self, engineer_id: str, password: str) -> EngineerRecord | None:
        ident = engineer_id.strip()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM engineers WHERE UPPER(engineer_id) = UPPER(?)",
                (ident,),
            ).fetchone()
            if not row and ident:
                by_name = conn.execute(
                    "SELECT * FROM engineers WHERE LOWER(TRIM(full_name)) = LOWER(?)",
                    (ident,),
                ).fetchall()
                if len(by_name) == 1:
                    row = by_name[0]
            if not row:
                return None
            stored_hash = row["password_hash"] or ""
            if stored_hash:
                if not verify_password(password, stored_hash):
                    return None
            elif password != DEFAULT_ENGINEER_PASSWORD:
                return None
            wmap = self._workload_map(conn)
        return self._row_to_engineer(row, wmap.get(row["engineer_id"], 0))

    def create_engineer(self, payload: EngineerCreateRequest) -> EngineerRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        pw = payload.password.strip() if payload.password and payload.password.strip() else DEFAULT_ENGINEER_PASSWORD
        pw_hash = hash_password(pw)

        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            rows = conn.execute("SELECT engineer_id FROM engineers").fetchall()
            max_num = 0
            for r in rows:
                parts = str(r["engineer_id"]).split("-")
                if len(parts) == 2 and parts[1].isdigit():
                    max_num = max(max_num, int(parts[1]))
            eng_id = f"ENG-{max_num + 1:04d}"

            avail: EngineerAvailability = payload.availability
            is_active = 0 if avail == "Inactive" else 1
            conn.execute(
                """
                INSERT INTO engineers (
                    engineer_id, full_name, contact_number, specialisation,
                    working_zone, availability, is_active, password_hash,
                    created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    eng_id,
                    payload.full_name.strip(),
                    payload.contact_number.strip(),
                    payload.specialisation,
                    payload.working_zone.strip(),
                    avail,
                    is_active,
                    pw_hash,
                    now_iso,
                    now_iso,
                ),
            )
            conn.commit()
        created = self.get_engineer(eng_id)
        assert created is not None
        return created

    def update_engineer(
        self, engineer_id: str, payload: EngineerUpdateRequest
    ) -> EngineerRecord | None:
        existing = self.get_engineer(engineer_id)
        if not existing:
            return None

        full_name = payload.full_name.strip() if payload.full_name is not None else existing.full_name
        contact = payload.contact_number.strip() if payload.contact_number is not None else existing.contact_number
        spec = payload.specialisation if payload.specialisation is not None else existing.specialisation
        zone = payload.working_zone.strip() if payload.working_zone is not None else existing.working_zone

        is_active = payload.is_active if payload.is_active is not None else existing.is_active
        availability = payload.availability if payload.availability is not None else existing.availability

        if payload.is_active is False:
            availability = "Inactive"
        elif payload.is_active is True and availability == "Inactive":
            availability = "Available"
        elif payload.availability == "Inactive":
            is_active = False
        elif payload.availability is not None and payload.availability != "Inactive":
            is_active = True

        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            if payload.password and payload.password.strip():
                pw_hash = hash_password(payload.password.strip())
                conn.execute(
                    """
                    UPDATE engineers
                    SET full_name = ?, contact_number = ?, specialisation = ?,
                        working_zone = ?, availability = ?, is_active = ?,
                        password_hash = ?, updated_at_utc = ?
                    WHERE UPPER(engineer_id) = UPPER(?)
                    """,
                    (
                        full_name, contact, spec, zone, availability,
                        1 if is_active else 0, pw_hash, now_iso, engineer_id.strip(),
                    ),
                )
            else:
                conn.execute(
                    """
                    UPDATE engineers
                    SET full_name = ?, contact_number = ?, specialisation = ?,
                        working_zone = ?, availability = ?, is_active = ?, updated_at_utc = ?
                    WHERE UPPER(engineer_id) = UPPER(?)
                    """,
                    (
                        full_name, contact, spec, zone, availability,
                        1 if is_active else 0, now_iso, engineer_id.strip(),
                    ),
                )
            conn.commit()
        return self.get_engineer(engineer_id)

    # --- Work Orders & Checkpoints ---

    def assign_work_order(
        self,
        tracking_id: str,
        payload: WorkOrderAssignRequest,
        assigned_by: str,
    ) -> tuple[WorkOrderRecord, ComplaintRecord, EngineerRecord]:
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        year = now_dt.year

        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")

            comp_row = conn.execute(
                "SELECT * FROM citizen_complaints WHERE UPPER(tracking_id) = UPPER(?)",
                (tracking_id.strip(),),
            ).fetchone()
            if not comp_row:
                conn.rollback()
                raise KeyError(f"Complaint '{tracking_id}' not found.")

            active_wo = conn.execute(
                """
                SELECT work_order_id FROM work_orders
                WHERE UPPER(complaint_tracking_id) = UPPER(?)
                  AND status NOT IN ('Declined', 'Cancelled')
                """,
                (comp_row["tracking_id"],),
            ).fetchone()
            if active_wo or comp_row["status"] == "Assigned":
                wo_ref = active_wo["work_order_id"] if active_wo else comp_row["work_order_id"]
                conn.rollback()
                raise ValueError(
                    f"DUPLICATE_ASSIGNMENT: Complaint {comp_row['tracking_id']} is already assigned to active work order {wo_ref}."
                )

            eng_row = conn.execute(
                "SELECT * FROM engineers WHERE UPPER(engineer_id) = UPPER(?)",
                (payload.engineer_id.strip(),),
            ).fetchone()
            if not eng_row:
                conn.rollback()
                raise KeyError(f"Engineer '{payload.engineer_id}' not found.")
            if not bool(eng_row["is_active"]) or eng_row["availability"] == "Inactive":
                conn.rollback()
                raise PermissionError(
                    f"Engineer {eng_row['full_name']} ({eng_row['engineer_id']}) is inactive and cannot be assigned."
                )

            wo_rows = conn.execute(
                "SELECT work_order_id FROM work_orders WHERE work_order_id LIKE ?",
                (f"WO-{year}-%",),
            ).fetchall()
            max_seq = 0
            for r in wo_rows:
                parts = str(r["work_order_id"]).split("-")
                if len(parts) == 3 and parts[2].isdigit():
                    max_seq = max(max_seq, int(parts[2]))
            wo_id = f"WO-{year}-{max_seq + 1:04d}"

            conn.execute(
                """
                INSERT INTO work_orders (
                    work_order_id, complaint_tracking_id, engineer_id,
                    engineer_name, engineer_specialisation, engineer_zone,
                    priority, instructions, deadline_utc, assigned_at_utc,
                    assigned_by, status, repair_authorisation_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
                """,
                (
                    wo_id,
                    comp_row["tracking_id"],
                    eng_row["engineer_id"],
                    eng_row["full_name"],
                    eng_row["specialisation"],
                    eng_row["working_zone"],
                    payload.priority,
                    payload.instructions.strip(),
                    payload.deadline_utc.strip(),
                    now_iso,
                    assigned_by,
                    "Pending Acceptance",
                ),
            )

            conn.execute(
                """
                UPDATE citizen_complaints
                SET status = 'Assigned',
                    priority = ?,
                    work_order_id = ?,
                    assigned_engineer_id = ?,
                    assigned_engineer_name = ?,
                    assigned_at_utc = ?,
                    updated_at_utc = ?
                WHERE tracking_id = ?
                """,
                (
                    payload.priority,
                    wo_id,
                    eng_row["engineer_id"],
                    eng_row["full_name"],
                    now_iso,
                    now_iso,
                    comp_row["tracking_id"],
                ),
            )

            if eng_row["availability"] == "Available":
                conn.execute(
                    "UPDATE engineers SET availability = 'Assigned', updated_at_utc = ? WHERE engineer_id = ?",
                    (now_iso, eng_row["engineer_id"]),
                )

            self._record_timeline_event(
                conn,
                tracking_id=comp_row["tracking_id"],
                event_key="ENGINEER_ASSIGNED",
                public_title="Field engineer assigned",
                public_detail="A municipal field crew has been assigned to investigate the reported issue.",
                created_at_utc=now_iso,
            )
            self._insert_engineer_notification(
                conn,
                engineer_id=eng_row["engineer_id"],
                event_type="WORK_ORDER_ASSIGNED",
                work_order_id=wo_id,
                complaint_tracking_id=comp_row["tracking_id"],
                title=f"New Work Order Assigned — {wo_id}",
                message=f"Assigned {comp_row['issue_type']} at {comp_row['location_text']} ({comp_row['tracking_id']}). Priority: {payload.priority}.",
                created_at_utc=now_iso,
            )

            conn.commit()

        wo = self.get_work_order(wo_id)
        comp = self.get_by_tracking_id(comp_row["tracking_id"])
        eng = self.get_engineer(eng_row["engineer_id"])
        assert wo is not None and comp is not None and eng is not None
        return wo, comp, eng

    def list_work_orders(self, engineer_id: str | None = None) -> list[WorkOrderRecord]:
        base_sql = """
            SELECT w.*, c.issue_type, c.location_text, c.latitude, c.longitude,
                   c.description AS complaint_description, c.has_photo
            FROM work_orders w
            JOIN citizen_complaints c ON w.complaint_tracking_id = c.tracking_id
        """
        with self._connect() as conn:
            if engineer_id:
                rows = conn.execute(
                    base_sql + " WHERE UPPER(w.engineer_id) = UPPER(?) ORDER BY w.assigned_at_utc DESC",
                    (engineer_id.strip(),),
                ).fetchall()
            else:
                rows = conn.execute(base_sql + " ORDER BY w.assigned_at_utc DESC").fetchall()
            wo_ids = [r["work_order_id"] for r in rows]
            pmap, bmap = self._load_photos_and_blockers(conn, wo_ids)
        return [
            self._row_to_work_order(r, pmap.get(r["work_order_id"], []), bmap.get(r["work_order_id"], []))
            for r in rows
        ]

    def get_work_order(self, work_order_id: str) -> WorkOrderRecord | None:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT w.*, c.issue_type, c.location_text, c.latitude, c.longitude,
                       c.description AS complaint_description, c.has_photo
                FROM work_orders w
                JOIN citizen_complaints c ON w.complaint_tracking_id = c.tracking_id
                WHERE UPPER(w.work_order_id) = UPPER(?)
                """,
                (work_order_id.strip(),),
            ).fetchone()
            if not row:
                return None
            pmap, bmap = self._load_photos_and_blockers(conn, [row["work_order_id"]])
        return self._row_to_work_order(
            row, pmap.get(row["work_order_id"], []), bmap.get(row["work_order_id"], [])
        )

    def _require_owned_wo(
        self, conn: sqlite3.Connection, work_order_id: str, engineer_id: str
    ) -> sqlite3.Row:
        row = conn.execute(
            "SELECT * FROM work_orders WHERE UPPER(work_order_id) = UPPER(?)",
            (work_order_id.strip(),),
        ).fetchone()
        if not row:
            raise KeyError(f"Work order '{work_order_id}' not found.")
        if row["engineer_id"].upper() != engineer_id.strip().upper():
            raise PermissionError("You are only authorised to update work orders assigned to your account.")
        return row

    @staticmethod
    def _record_timeline_event(
        conn: sqlite3.Connection,
        *,
        tracking_id: str,
        event_key: str,
        public_title: str,
        public_detail: str,
        created_at_utc: str,
    ) -> None:
        conn.execute(
            """
            INSERT INTO complaint_timeline_events (
                event_id, complaint_tracking_id, event_key, public_title, public_detail, created_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                f"EVT-{uuid.uuid4().hex[:8].upper()}",
                tracking_id,
                event_key,
                public_title,
                public_detail,
                created_at_utc,
            ),
        )

    @staticmethod
    def _insert_engineer_notification(
        conn: sqlite3.Connection,
        *,
        engineer_id: str,
        event_type: str,
        work_order_id: str,
        complaint_tracking_id: str,
        title: str,
        message: str,
        created_at_utc: str,
    ) -> None:
        conn.execute(
            """
            INSERT INTO engineer_notifications (
                notification_id, engineer_id, event_type, work_order_id,
                complaint_tracking_id, title, message, is_read, created_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                f"ENGN-{uuid.uuid4().hex[:8].upper()}",
                engineer_id,
                event_type,
                work_order_id,
                complaint_tracking_id,
                title,
                message,
                created_at_utc,
            ),
        )

    def _insert_notification(
        self,
        conn: sqlite3.Connection,
        *,
        event_type: str,
        row: sqlite3.Row,
        title: str,
        message: str,
        created_at_utc: str,
    ) -> None:
        conn.execute(
            """
            INSERT INTO authority_notifications (
                notification_id, event_type, work_order_id, complaint_tracking_id,
                engineer_id, engineer_name, title, message, is_read, created_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                f"NOTIF-{uuid.uuid4().hex[:8].upper()}",
                event_type,
                row["work_order_id"],
                row["complaint_tracking_id"],
                row["engineer_id"],
                row["engineer_name"],
                title,
                message,
                created_at_utc,
            ),
        )

    def accept_work_order(self, work_order_id: str, engineer_id: str) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] != "Pending Acceptance":
                    raise ValueError(
                        f"Cannot accept work order in '{row['status']}' status; only 'Pending Acceptance' can be accepted."
                    )
                conn.execute(
                    "UPDATE work_orders SET status = 'Accepted', accepted_at_utc = ? WHERE work_order_id = ?",
                    (now_iso, row["work_order_id"]),
                )
                self._insert_notification(
                    conn,
                    event_type="WORK_ORDER_ACCEPTED",
                    row=row,
                    title=f"Work Order {row['work_order_id']} Accepted",
                    message=f"{row['engineer_name']} ({row['engineer_id']}) accepted work order for complaint {row['complaint_tracking_id']}.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def decline_work_order(
        self,
        work_order_id: str,
        engineer_id: str,
        reason: str,
        explanation: str | None = None,
    ) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        clean_explanation = explanation.strip() if explanation and explanation.strip() else None
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] != "Pending Acceptance":
                    raise ValueError(
                        f"Cannot decline work order in '{row['status']}' status; only 'Pending Acceptance' can be declined."
                    )
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Declined', declined_at_utc = ?, decline_reason = ?, decline_explanation = ?
                    WHERE work_order_id = ?
                    """,
                    (now_iso, reason, clean_explanation, row["work_order_id"]),
                )
                conn.execute(
                    "UPDATE citizen_complaints SET status = 'Under Review', updated_at_utc = ? WHERE tracking_id = ?",
                    (now_iso, row["complaint_tracking_id"]),
                )
                remaining = conn.execute(
                    "SELECT COUNT(*) AS cnt FROM work_orders WHERE engineer_id = ? AND status NOT IN ('Declined', 'Resolved', 'Completed', 'Cancelled')",
                    (row["engineer_id"],),
                ).fetchone()
                if remaining and int(remaining["cnt"]) == 0:
                    conn.execute(
                        """
                        UPDATE engineers
                        SET availability = CASE WHEN availability = 'Assigned' THEN 'Available' ELSE availability END,
                            updated_at_utc = ?
                        WHERE engineer_id = ?
                        """,
                        (now_iso, row["engineer_id"]),
                    )
                detail_suffix = f" ({clean_explanation})" if clean_explanation else ""
                self._insert_notification(
                    conn,
                    event_type="WORK_ORDER_DECLINED",
                    row=row,
                    title=f"Work Order {row['work_order_id']} Declined — Reassignment Needed",
                    message=f"{row['engineer_name']} declined {row['work_order_id']} ({row['complaint_tracking_id']}). Reason: {reason}{detail_suffix}.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    # --- Checkpoint Transitions ---

    def mark_en_route(self, work_order_id: str, engineer_id: str) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] != "Accepted":
                    raise ValueError(
                        f"Cannot mark En Route from '{row['status']}'; work order must be 'Accepted' first."
                    )
                conn.execute(
                    "UPDATE work_orders SET status = 'En Route', en_route_at_utc = ? WHERE work_order_id = ?",
                    (now_iso, row["work_order_id"]),
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def mark_arrived(
        self,
        work_order_id: str,
        engineer_id: str,
        latitude: float | None = None,
        longitude: float | None = None,
    ) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] not in ("Accepted", "En Route"):
                    raise ValueError(
                        f"Cannot mark Arrival from '{row['status']}'; must be 'Accepted' or 'En Route'."
                    )
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Arrived at Site',
                        arrived_at_utc = ?,
                        arrival_latitude = ?,
                        arrival_longitude = ?
                    WHERE work_order_id = ?
                    """,
                    (now_iso, latitude, longitude, row["work_order_id"]),
                )
                self._record_timeline_event(
                    conn,
                    tracking_id=row["complaint_tracking_id"],
                    event_key="INSPECTION_STARTED",
                    public_title="Site inspection started",
                    public_detail="The field team has arrived on site and started inspection.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def save_inspection(
        self,
        work_order_id: str,
        engineer_id: str,
        observations: str | None = None,
        identified_issue: IdentifiedIssueType | None = None,
    ) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] not in ("Arrived at Site", "Inspection in Progress"):
                    raise ValueError(
                        f"Cannot save site inspection in '{row['status']}'; engineer must arrive at site first."
                    )
                started = row["inspection_started_at_utc"] or now_iso
                next_obs = (
                    observations.strip()
                    if observations is not None
                    else row["inspection_observations"]
                )
                next_issue = identified_issue or row["identified_issue"]
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Inspection in Progress',
                        inspection_started_at_utc = ?,
                        inspection_observations = ?,
                        inspection_saved_at_utc = ?,
                        identified_issue = ?
                    WHERE work_order_id = ?
                    """,
                    (started, next_obs, now_iso, next_issue, row["work_order_id"]),
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def submit_findings(
        self,
        work_order_id: str,
        engineer_id: str,
        observations: str,
        identified_issue: IdentifiedIssueType,
    ) -> WorkOrderRecord:
        clean_obs = observations.strip()
        if not clean_obs:
            raise ValueError("Inspection observations are required before submitting findings.")
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] not in ("Arrived at Site", "Inspection in Progress"):
                    raise ValueError(
                        f"Cannot submit findings from '{row['status']}'; inspection must be active first."
                    )
                started = row["inspection_started_at_utc"] or now_iso
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Findings Submitted',
                        inspection_started_at_utc = ?,
                        inspection_observations = ?,
                        inspection_saved_at_utc = ?,
                        identified_issue = ?,
                        findings_submitted_at_utc = ?
                    WHERE work_order_id = ?
                    """,
                    (started, clean_obs, now_iso, identified_issue, now_iso, row["work_order_id"]),
                )
                self._insert_notification(
                    conn,
                    event_type="WORK_ORDER_FINDINGS_SUBMITTED",
                    row=row,
                    title=f"Inspection Findings Submitted — {row['work_order_id']}",
                    message=f"{row['engineer_name']} identified '{identified_issue}' on {row['complaint_tracking_id']}. Repair authorisation is currently {row['repair_authorisation_status']}.",
                    created_at_utc=now_iso,
                )
                self._record_timeline_event(
                    conn,
                    tracking_id=row["complaint_tracking_id"],
                    event_key="INSPECTION_COMPLETED",
                    public_title="Site inspection completed",
                    public_detail="Initial site inspection findings have been recorded.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def request_repair_approval(
        self, work_order_id: str, engineer_id: str
    ) -> WorkOrderRecord:
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] != "Findings Submitted":
                    raise ValueError(
                        f"Cannot enter Awaiting Repair Approval from '{row['status']}'; submit findings first."
                    )
                conn.execute(
                    "UPDATE work_orders SET status = 'Awaiting Repair Approval' WHERE work_order_id = ?",
                    (row["work_order_id"],),
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def authorise_repair(
        self, work_order_id: str, authorised_by: str
    ) -> WorkOrderRecord:
        """Authority-only endpoint to grant repair/valve-isolation authorisation."""
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = conn.execute(
                    "SELECT * FROM work_orders WHERE UPPER(work_order_id) = UPPER(?)",
                    (work_order_id.strip(),),
                ).fetchone()
                if not row:
                    raise KeyError(f"Work order '{work_order_id}' not found.")
                if row["status"] not in ("Findings Submitted", "Awaiting Repair Approval"):
                    raise ValueError(
                        f"Cannot grant repair authorisation while status is '{row['status']}'; findings must be submitted first."
                    )
                conn.execute(
                    """
                    UPDATE work_orders
                    SET repair_authorisation_status = 'Granted',
                        repair_authorised_at_utc = ?,
                        repair_authorised_by = ?
                    WHERE work_order_id = ?
                    """,
                    (now_iso, authorised_by, row["work_order_id"]),
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def start_repair(self, work_order_id: str, engineer_id: str) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] not in ("Findings Submitted", "Awaiting Repair Approval", "Rework Requested"):
                    raise ValueError(
                        f"Cannot start repair from '{row['status']}'."
                    )
                if (row["repair_authorisation_status"] or "Pending") != "Granted":
                    raise PermissionError(
                        "Repair authorisation is still Pending. Authority approval is required before starting repair execution."
                    )
                is_rework = row["status"] == "Rework Requested"
                conn.execute(
                    "UPDATE work_orders SET status = 'Repair in Progress', repair_started_at_utc = COALESCE(repair_started_at_utc, ?) WHERE work_order_id = ?",
                    (now_iso, row["work_order_id"]),
                )
                conn.execute(
                    "UPDATE citizen_complaints SET updated_at_utc = ? WHERE tracking_id = ?",
                    (now_iso, row["complaint_tracking_id"]),
                )
                self._record_timeline_event(
                    conn,
                    tracking_id=row["complaint_tracking_id"],
                    event_key="REWORK_STARTED" if is_rework else "REPAIR_STARTED",
                    public_title="Follow-up repair work started" if is_rework else "Repair work started",
                    public_detail=(
                        "Field crew resumed repair work to address verification feedback."
                        if is_rework
                        else "Repair work is currently in progress at the site."
                    ),
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def submit_repair(
        self,
        work_order_id: str,
        engineer_id: str,
        repair_description: str,
        materials_used: str | None = None,
    ) -> WorkOrderRecord:
        clean_desc = repair_description.strip()
        if not clean_desc:
            raise ValueError("Repair description is required.")
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if (row["repair_authorisation_status"] or "Pending") != "Granted":
                    raise PermissionError(
                        "Repair authorisation is still Pending. Cannot submit repair without authorisation."
                    )
                if row["status"] != "Repair in Progress":
                    raise ValueError(
                        f"Cannot submit repair from '{row['status']}'; mark Repair in Progress first."
                    )
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Repair Submitted',
                        repair_description = ?,
                        materials_used = ?,
                        repair_submitted_at_utc = ?
                    WHERE work_order_id = ?
                    """,
                    (
                        clean_desc,
                        materials_used.strip() if materials_used and materials_used.strip() else None,
                        now_iso,
                        row["work_order_id"],
                    ),
                )
                conn.execute(
                    "UPDATE citizen_complaints SET updated_at_utc = ? WHERE tracking_id = ?",
                    (now_iso, row["complaint_tracking_id"]),
                )
                is_rework_resubmit = bool(row["rework_requested_at_utc"])
                self._insert_notification(
                    conn,
                    event_type=(
                        "WORK_ORDER_REWORK_RESUBMITTED"
                        if is_rework_resubmit
                        else "WORK_ORDER_REPAIR_SUBMITTED"
                    ),
                    row=row,
                    title=(
                        f"Rework Resubmitted — {row['work_order_id']}"
                        if is_rework_resubmit
                        else f"Repair Submitted — {row['work_order_id']}"
                    ),
                    message=f"{row['engineer_name']} submitted completed repair for {row['complaint_tracking_id']}. Ready for authority verification.",
                    created_at_utc=now_iso,
                )
                self._record_timeline_event(
                    conn,
                    tracking_id=row["complaint_tracking_id"],
                    event_key="REPAIR_SUBMITTED",
                    public_title="Repair completed and awaiting verification",
                    public_detail="Repair work has been completed and submitted for municipal authority verification.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def mark_awaiting_verification(
        self, work_order_id: str, engineer_id: str
    ) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] != "Repair Submitted":
                    raise ValueError(
                        f"Cannot move to Awaiting Verification from '{row['status']}'; repair must be submitted first."
                    )
                conn.execute(
                    "UPDATE work_orders SET status = 'Awaiting Verification', awaiting_verification_at_utc = ? WHERE work_order_id = ?",
                    (now_iso, row["work_order_id"]),
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def add_work_order_photo(
        self,
        work_order_id: str,
        engineer_id: str,
        category: PhotoCategory,
        filename: str,
    ) -> WorkOrderPhotoRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        photo_id = f"PHO-{uuid.uuid4().hex[:8].upper()}"
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] in ("Pending Acceptance", "Declined", "Cancelled", "Completed", "Resolved"):
                    raise ValueError(
                        f"Cannot upload field photos while work order is in '{row['status']}' status."
                    )
                if category in ("repair_before", "repair_after") and (row["repair_authorisation_status"] or "Pending") != "Granted":
                    raise PermissionError(
                        "Cannot upload repair photos while repair authorisation is Pending."
                    )
                conn.execute(
                    """
                    INSERT INTO work_order_photos (
                        photo_id, work_order_id, category, filename, uploaded_by, uploaded_at_utc
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (photo_id, row["work_order_id"], category, filename, engineer_id, now_iso),
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        return WorkOrderPhotoRecord(
            photo_id=photo_id,
            work_order_id=row["work_order_id"],
            category=category,
            filename=filename,
            uploaded_by=engineer_id,
            uploaded_at_utc=now_iso,
        )

    def get_work_order_photo(self, photo_id: str) -> WorkOrderPhotoRecord | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM work_order_photos WHERE photo_id = ?",
                (photo_id.strip(),),
            ).fetchone()
        if not row:
            return None
        return WorkOrderPhotoRecord(
            photo_id=row["photo_id"],
            work_order_id=row["work_order_id"],
            category=row["category"],
            filename=row["filename"],
            uploaded_by=row["uploaded_by"],
            uploaded_at_utc=row["uploaded_at_utc"],
        )

    def raise_blocker(
        self,
        work_order_id: str,
        engineer_id: str,
        reason: BlockerReason,
        note: str | None = None,
        photo_id: str | None = None,
    ) -> WorkOrderBlockerRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        blocker_id = f"BLK-{uuid.uuid4().hex[:8].upper()}"
        clean_note = note.strip() if note and note.strip() else None
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_owned_wo(conn, work_order_id, engineer_id)
                if row["status"] in ("Pending Acceptance", "Declined", "Cancelled", "Completed", "Resolved"):
                    raise ValueError(
                        f"Cannot raise blocker when work order is '{row['status']}'."
                    )
                conn.execute(
                    """
                    INSERT INTO work_order_blockers (
                        blocker_id, work_order_id, complaint_tracking_id,
                        engineer_id, engineer_name, reason, note, photo_id, created_at_utc
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        blocker_id,
                        row["work_order_id"],
                        row["complaint_tracking_id"],
                        row["engineer_id"],
                        row["engineer_name"],
                        reason,
                        clean_note,
                        photo_id,
                        now_iso,
                    ),
                )
                note_suffix = f" — {clean_note}" if clean_note else ""
                self._insert_notification(
                    conn,
                    event_type="WORK_ORDER_BLOCKER_RAISED",
                    row=row,
                    title=f"Blocker Raised — {row['work_order_id']}",
                    message=f"{row['engineer_name']} reported blocker '{reason}' on {row['complaint_tracking_id']}{note_suffix}.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        return WorkOrderBlockerRecord(
            blocker_id=blocker_id,
            work_order_id=row["work_order_id"],
            complaint_tracking_id=row["complaint_tracking_id"],
            engineer_id=row["engineer_id"],
            engineer_name=row["engineer_name"],
            reason=reason,
            note=clean_note,
            photo_id=photo_id,
            created_at_utc=now_iso,
        )

    # --- Authority Notifications ---

    def list_notifications(self) -> list[AuthorityNotification]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM authority_notifications ORDER BY created_at_utc DESC LIMIT 50"
            ).fetchall()
        return [
            AuthorityNotification(
                notification_id=r["notification_id"],
                event_type=r["event_type"],
                work_order_id=r["work_order_id"],
                complaint_tracking_id=r["complaint_tracking_id"],
                engineer_id=r["engineer_id"],
                engineer_name=r["engineer_name"],
                title=r["title"],
                message=r["message"],
                is_read=bool(r["is_read"]),
                created_at_utc=r["created_at_utc"],
            )
            for r in rows
        ]

    def mark_notification_read(self, notification_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "UPDATE authority_notifications SET is_read = 1 WHERE notification_id = ?",
                (notification_id.strip(),),
            )
            conn.commit()
            return cur.rowcount > 0

    # --- Authority Verification & Rework ---

    @staticmethod
    def _require_verifiable_wo(
        conn: sqlite3.Connection, work_order_id: str
    ) -> sqlite3.Row:
        row = conn.execute(
            "SELECT * FROM work_orders WHERE UPPER(work_order_id) = UPPER(?)",
            (work_order_id.strip(),),
        ).fetchone()
        if not row:
            raise KeyError(f"Work order '{work_order_id}' not found.")
        if row["status"] in ("Resolved", "Completed"):
            raise ValueError(
                f"DUPLICATE_CLOSURE: Work order {row['work_order_id']} is already closed ({row['status']})."
            )
        if row["status"] not in ("Repair Submitted", "Awaiting Verification"):
            raise ValueError(
                f"Work order {row['work_order_id']} is in '{row['status']}' status; repair must be submitted before authority verification."
            )
        return row

    def verify_approve_and_close(
        self,
        work_order_id: str,
        verified_by: str,
        note: str | None = None,
    ) -> WorkOrderRecord:
        now_iso = datetime.now(timezone.utc).isoformat()
        clean_note = note.strip() if note and note.strip() else None
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_verifiable_wo(conn, work_order_id)
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Resolved',
                        verified_by = ?,
                        verified_at_utc = ?,
                        verification_review_note = COALESCE(?, verification_review_note),
                        verification_reviewed_by = ?,
                        verification_reviewed_at_utc = ?
                    WHERE work_order_id = ?
                    """,
                    (
                        verified_by,
                        now_iso,
                        clean_note,
                        verified_by,
                        now_iso,
                        row["work_order_id"],
                    ),
                )
                conn.execute(
                    "UPDATE citizen_complaints SET status = 'Resolved', updated_at_utc = ? WHERE tracking_id = ?",
                    (now_iso, row["complaint_tracking_id"]),
                )
                remaining = conn.execute(
                    "SELECT COUNT(*) AS cnt FROM work_orders WHERE engineer_id = ? AND status NOT IN ('Declined', 'Resolved', 'Completed', 'Cancelled')",
                    (row["engineer_id"],),
                ).fetchone()
                if remaining and int(remaining["cnt"]) == 0:
                    conn.execute(
                        """
                        UPDATE engineers
                        SET availability = CASE WHEN availability = 'Assigned' THEN 'Available' ELSE availability END,
                            updated_at_utc = ?
                        WHERE engineer_id = ?
                        """,
                        (now_iso, row["engineer_id"]),
                    )
                self._record_timeline_event(
                    conn,
                    tracking_id=row["complaint_tracking_id"],
                    event_key="ISSUE_RESOLVED",
                    public_title="Issue resolved",
                    public_detail="Repair verified and approved by municipal authority. Case closed.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def verify_request_rework(
        self,
        work_order_id: str,
        reviewed_by: str,
        reason: str,
    ) -> WorkOrderRecord:
        clean_reason = reason.strip()
        if not clean_reason:
            raise ValueError("A rework reason is required.")
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_verifiable_wo(conn, work_order_id)
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Rework Requested',
                        rework_reason = ?,
                        rework_requested_by = ?,
                        rework_requested_at_utc = ?,
                        verification_reviewed_by = ?,
                        verification_reviewed_at_utc = ?
                    WHERE work_order_id = ?
                    """,
                    (
                        clean_reason,
                        reviewed_by,
                        now_iso,
                        reviewed_by,
                        now_iso,
                        row["work_order_id"],
                    ),
                )
                conn.execute(
                    "UPDATE citizen_complaints SET status = 'Assigned', updated_at_utc = ? WHERE tracking_id = ?",
                    (now_iso, row["complaint_tracking_id"]),
                )
                self._insert_engineer_notification(
                    conn,
                    engineer_id=row["engineer_id"],
                    event_type="WORK_ORDER_REWORK_REQUESTED",
                    work_order_id=row["work_order_id"],
                    complaint_tracking_id=row["complaint_tracking_id"],
                    title=f"Rework Requested — {row['work_order_id']}",
                    message=f"Municipal authority requested rework for {row['complaint_tracking_id']}: {clean_reason}",
                    created_at_utc=now_iso,
                )
                self._record_timeline_event(
                    conn,
                    tracking_id=row["complaint_tracking_id"],
                    event_key="REWORK_REQUESTED",
                    public_title="Additional rework required",
                    public_detail="Verification review requested follow-up repair work before final closure.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    def verify_keep_under_review(
        self,
        work_order_id: str,
        reviewed_by: str,
        note: str,
    ) -> WorkOrderRecord:
        clean_note = note.strip()
        if not clean_note:
            raise ValueError("A verification review note is required.")
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._require_verifiable_wo(conn, work_order_id)
                conn.execute(
                    """
                    UPDATE work_orders
                    SET status = 'Awaiting Verification',
                        awaiting_verification_at_utc = COALESCE(awaiting_verification_at_utc, ?),
                        verification_review_note = ?,
                        verification_reviewed_by = ?,
                        verification_reviewed_at_utc = ?
                    WHERE work_order_id = ?
                    """,
                    (
                        now_iso,
                        clean_note,
                        reviewed_by,
                        now_iso,
                        row["work_order_id"],
                    ),
                )
                conn.execute(
                    "UPDATE citizen_complaints SET updated_at_utc = ? WHERE tracking_id = ?",
                    (now_iso, row["complaint_tracking_id"]),
                )
                self._record_timeline_event(
                    conn,
                    tracking_id=row["complaint_tracking_id"],
                    event_key="UNDER_VERIFICATION",
                    public_title="Verification review ongoing",
                    public_detail="Municipal authority is reviewing the completed repair work.",
                    created_at_utc=now_iso,
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        updated = self.get_work_order(row["work_order_id"])
        assert updated is not None
        return updated

    # --- Engineer Notifications ---

    def list_engineer_notifications(self, engineer_id: str) -> list[EngineerNotification]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM engineer_notifications
                WHERE UPPER(engineer_id) = UPPER(?)
                ORDER BY created_at_utc DESC
                LIMIT 30
                """,
                (engineer_id.strip(),),
            ).fetchall()
        return [
            EngineerNotification(
                notification_id=r["notification_id"],
                event_type=r["event_type"],
                work_order_id=r["work_order_id"],
                complaint_tracking_id=r["complaint_tracking_id"],
                title=r["title"],
                message=r["message"],
                is_read=bool(r["is_read"]),
                created_at_utc=r["created_at_utc"],
            )
            for r in rows
        ]

    def mark_engineer_notification_read(
        self, notification_id: str, engineer_id: str
    ) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE engineer_notifications
                SET is_read = 1
                WHERE notification_id = ? AND UPPER(engineer_id) = UPPER(?)
                """,
                (notification_id.strip(), engineer_id.strip()),
            )
            conn.commit()
            return cur.rowcount > 0

    # --- Public Citizen Tracking (Sanitised) ---

    @staticmethod
    def _derive_public_status(
        complaint_status: str, wo_status: str | None
    ) -> tuple[PublicTrackingStatus, str | None]:
        if complaint_status == "Resolved" or wo_status in ("Resolved", "Completed"):
            return "Resolved", "Verified and closed"
        if wo_status == "Rework Requested":
            return "Rework Required", "Follow-up repair scheduled"
        if wo_status in ("Repair Submitted", "Awaiting Verification"):
            return "Awaiting Verification", "Repair completed, awaiting verification"
        if wo_status == "Repair in Progress":
            return "Repair in Progress", "Field repair underway"
        if wo_status in (
            "Arrived at Site",
            "Inspection in Progress",
            "Findings Submitted",
            "Awaiting Repair Approval",
        ):
            return "Inspection in Progress", "On-site inspection underway"
        if wo_status in ("Pending Acceptance", "Accepted", "En Route") or (
            complaint_status == "Assigned"
        ):
            return "Engineer Assigned", "Field crew assigned"
        if complaint_status == "Under Review":
            return "Under Authority Review", None
        return "Complaint Submitted", None

    def get_public_tracking(
        self, tracking_id: str
    ) -> PublicComplaintTrackingResponse | None:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT c.tracking_id, c.issue_type, c.location_text, c.description,
                       c.has_photo, c.status, c.priority, c.work_order_id,
                       c.created_at_utc, c.updated_at_utc,
                       w.status AS wo_status
                FROM citizen_complaints c
                LEFT JOIN work_orders w ON c.work_order_id = w.work_order_id
                WHERE UPPER(c.tracking_id) = UPPER(?)
                """,
                (tracking_id.strip(),),
            ).fetchone()
            if not row:
                return None

            evt_rows = conn.execute(
                """
                SELECT event_id, public_title, public_detail, created_at_utc
                FROM complaint_timeline_events
                WHERE UPPER(complaint_tracking_id) = UPPER(?)
                ORDER BY created_at_utc ASC, rowid ASC
                """,
                (row["tracking_id"],),
            ).fetchall()

        timeline = [
            PublicTimelineEvent(
                event_id=r["event_id"],
                public_title=r["public_title"],
                public_detail=r["public_detail"],
                created_at_utc=r["created_at_utc"],
            )
            for r in evt_rows
        ]
        public_status, wo_progress = self._derive_public_status(
            row["status"], row["wo_status"]
        )
        latest_update = (
            f"{timeline[-1].public_title} — {timeline[-1].public_detail}"
            if timeline
            else f"Current status: {public_status}."
        )
        return PublicComplaintTrackingResponse(
            tracking_id=row["tracking_id"],
            issue_type=row["issue_type"],
            location_text=row["location_text"],
            description=row["description"],
            has_photo=bool(row["has_photo"]),
            status=row["status"],
            public_status=public_status,
            latest_update=latest_update,
            priority=row["priority"],
            work_order_id=row["work_order_id"],
            work_order_progress=wo_progress,
            timeline=timeline,
            created_at_utc=row["created_at_utc"],
            updated_at_utc=row["updated_at_utc"],
        )


complaint_store = ComplaintStore()
