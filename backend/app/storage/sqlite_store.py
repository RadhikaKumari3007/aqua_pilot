"""SQLite persistence for imported GIS datasets, features, readiness reports, and topologies."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from app.core.config import settings
from app.schemas.network_data import (
    DatasetFeaturesResponse,
    DatasetSummary,
    NetworkReadinessReport,
    NetworkTopologyResponse,
)


class NetworkDatasetStore:
    """Thread-safe SQLite store isolating imported GIS datasets by dataset_id."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path or settings.database_path)

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS network_datasets (
                dataset_id TEXT PRIMARY KEY,
                dataset_name TEXT NOT NULL,
                created_at_utc TEXT NOT NULL,
                summary_json TEXT NOT NULL,
                features_json TEXT NOT NULL,
                readiness_json TEXT NOT NULL,
                topology_json TEXT NOT NULL
            )
            """
        )
        conn.commit()
        return conn

    def save_dataset(
        self,
        summary: DatasetSummary,
        features: DatasetFeaturesResponse,
        readiness: NetworkReadinessReport,
        topology: NetworkTopologyResponse,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO network_datasets (
                    dataset_id, dataset_name, created_at_utc,
                    summary_json, features_json, readiness_json, topology_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    summary.dataset_id,
                    summary.dataset_name,
                    summary.created_at_utc,
                    summary.model_dump_json(),
                    features.model_dump_json(),
                    readiness.model_dump_json(),
                    topology.model_dump_json(),
                ),
            )
            conn.commit()

    def list_summaries(self) -> list[DatasetSummary]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT summary_json FROM network_datasets ORDER BY created_at_utc DESC"
            ).fetchall()
        return [DatasetSummary.model_validate_json(r["summary_json"]) for r in rows]

    def get_summary(self, dataset_id: str) -> DatasetSummary | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT summary_json FROM network_datasets WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchone()
        return DatasetSummary.model_validate_json(row["summary_json"]) if row else None

    def get_features(self, dataset_id: str) -> DatasetFeaturesResponse | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT features_json FROM network_datasets WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchone()
        return (
            DatasetFeaturesResponse.model_validate_json(row["features_json"])
            if row
            else None
        )

    def get_readiness(self, dataset_id: str) -> NetworkReadinessReport | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT readiness_json FROM network_datasets WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchone()
        return (
            NetworkReadinessReport.model_validate_json(row["readiness_json"])
            if row
            else None
        )

    def get_topology(self, dataset_id: str) -> NetworkTopologyResponse | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT topology_json FROM network_datasets WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchone()
        return (
            NetworkTopologyResponse.model_validate_json(row["topology_json"])
            if row
            else None
        )

    def update_topology_and_readiness(
        self,
        dataset_id: str,
        topology: NetworkTopologyResponse,
        readiness: NetworkReadinessReport,
    ) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE network_datasets
                SET topology_json = ?, readiness_json = ?
                WHERE dataset_id = ?
                """,
                (topology.model_dump_json(), readiness.model_dump_json(), dataset_id),
            )
            conn.commit()
            return cur.rowcount > 0


dataset_store = NetworkDatasetStore()
