"""API routes for GIS dataset upload, feature inspection, readiness auditing, and topology retrieval."""

from __future__ import annotations

import shutil
import uuid
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.core.config import settings
from app.ingestion.parsers import ingest_uploaded_files, to_geo_feature_items
from app.ingestion.reconstructor import recompute_topology_metrics, reconstruct_network
from app.schemas.network_data import (
    ConnectionReviewRequest,
    DatasetFeaturesResponse,
    DatasetSummary,
    NetworkReadinessReport,
    NetworkTopologyResponse,
    UploadDatasetResponse,
)
from app.storage.sqlite_store import dataset_store

router = APIRouter(prefix="/network-data", tags=["network-data"])


@router.post(
    "/upload",
    response_model=UploadDatasetResponse,
    summary="Upload GIS/tabular files and reconstruct water network topology",
)
async def upload_network_data(
    files: list[UploadFile] = File(...),
    dataset_name: str | None = Form(None),
    spatial_tolerance_m: float = Form(settings.default_spatial_tolerance_m),
    declared_crs: str | None = Form(None),
) -> UploadDatasetResponse:
    """Ingest uploaded GIS files, reconstruct topology, and persist under a unique dataset_id."""
    if not files:
        raise HTTPException(status_code=400, detail="At least one file must be uploaded.")

    if spatial_tolerance_m <= 0 or spatial_tolerance_m > 100:
        raise HTTPException(
            status_code=400,
            detail="spatial_tolerance_m must be between 0 and 100 meters.",
        )

    dataset_id = f"gis-{uuid.uuid4().hex[:10]}"
    work_dir = Path(settings.upload_dir) / dataset_id
    uploaded_tuples: list[tuple[str, bytes]] = []

    try:
        for upload in files:
            content = await upload.read()
            uploaded_tuples.append((upload.filename or "uploaded_file", content))

        layers, file_results = ingest_uploaded_files(
            uploaded_files=uploaded_tuples,
            work_dir=work_dir,
            declared_crs=declared_crs.strip() if declared_crs else None,
        )

        processed_ok = any(r.status == "processed" for r in file_results)
        if not processed_ok or not layers:
            # Clean up empty failed staging directory
            shutil.rmtree(work_dir, ignore_errors=True)
            messages = "; ".join(r.message for r in file_results) or "No valid GIS layers found."
            raise HTTPException(status_code=400, detail=messages)

        resolved_name = (
            dataset_name.strip()
            if dataset_name and dataset_name.strip()
            else Path(uploaded_tuples[0][0]).stem
        )

        summary, readiness, topology = reconstruct_network(
            dataset_id=dataset_id,
            dataset_name=resolved_name,
            layers=layers,
            file_results=file_results,
            spatial_tolerance_m=spatial_tolerance_m,
        )

        features_payload = DatasetFeaturesResponse(
            dataset_id=dataset_id,
            total_features=sum(len(l.features) for l in layers),
            features=to_geo_feature_items(layers),
        )

        dataset_store.save_dataset(
            summary=summary,
            features=features_payload,
            readiness=readiness,
            topology=topology,
        )

        return UploadDatasetResponse(
            summary=summary,
            readiness=readiness,
            topology=topology,
        )
    except HTTPException:
        raise
    except Exception as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(
            status_code=400,
            detail=f"Failed to process uploaded GIS files: {exc}",
        ) from exc


@router.get(
    "",
    response_model=list[DatasetSummary],
    summary="List uploaded GIS datasets",
)
def list_network_datasets() -> list[DatasetSummary]:
    """Return summaries for all uploaded GIS datasets."""
    return dataset_store.list_summaries()


@router.get(
    "/{dataset_id}/summary",
    response_model=DatasetSummary,
    summary="Get dataset ingestion summary",
)
def get_dataset_summary(dataset_id: str) -> DatasetSummary:
    summary = dataset_store.get_summary(dataset_id)
    if not summary:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    return summary


@router.get(
    "/{dataset_id}/features",
    response_model=DatasetFeaturesResponse,
    summary="Get normalized extracted features",
)
def get_dataset_features(dataset_id: str) -> DatasetFeaturesResponse:
    features = dataset_store.get_features(dataset_id)
    if not features:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    return features


@router.get(
    "/{dataset_id}/readiness",
    response_model=NetworkReadinessReport,
    summary="Get Network Data Readiness Report",
)
def get_dataset_readiness(dataset_id: str) -> NetworkReadinessReport:
    readiness = dataset_store.get_readiness(dataset_id)
    if not readiness:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    return readiness


@router.get(
    "/{dataset_id}/topology",
    response_model=NetworkTopologyResponse,
    summary="Get canonical reconstructed network topology",
)
def get_dataset_topology(dataset_id: str) -> NetworkTopologyResponse:
    topology = dataset_store.get_topology(dataset_id)
    if not topology:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
    return topology


@router.post(
    "/{dataset_id}/connections/review",
    response_model=UploadDatasetResponse,
    summary="Approve or reject an inferred or ambiguous endpoint connection",
)
def review_inferred_connection(
    dataset_id: str,
    payload: ConnectionReviewRequest,
) -> UploadDatasetResponse:
    summary = dataset_store.get_summary(dataset_id)
    topology = dataset_store.get_topology(dataset_id)
    readiness = dataset_store.get_readiness(dataset_id)
    if not summary or not topology or not readiness:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")

    target_review = next(
        (r for r in topology.candidate_reviews if r.review_id == payload.review_id),
        None,
    )
    if not target_review:
        raise HTTPException(
            status_code=404,
            detail=f"Connection review '{payload.review_id}' not found.",
        )

    edge = next((e for e in topology.edges if e.id == target_review.edge_id), None)
    if not edge:
        raise HTTPException(
            status_code=404,
            detail=f"Edge '{target_review.edge_id}' not found.",
        )

    if payload.decision == "approve":
        chosen_node = payload.selected_node_id or target_review.selected_node_id or (
            target_review.candidate_node_ids[0] if target_review.candidate_node_ids else None
        )
        if not chosen_node:
            raise HTTPException(
                status_code=400,
                detail="selected_node_id is required to approve this connection.",
            )
        target_review.status = "approved"
        target_review.selected_node_id = chosen_node
        if target_review.endpoint == "start":
            edge.start_node_id = chosen_node
            edge.start_connection_method = "explicit_id"
        else:
            edge.end_node_id = chosen_node
            edge.end_connection_method = "explicit_id"

        # Promote edge to confirmed only if both ends have no pending unapproved inferred/ambiguous status
        pending_for_edge = [
            r
            for r in topology.candidate_reviews
            if r.edge_id == edge.id and r.status in ("inferred", "ambiguous")
        ]
        if edge.start_node_id and edge.end_node_id and not pending_for_edge:
            edge.connection_status = "confirmed"
            edge.approved = True
    else:
        target_review.status = "rejected"
        target_review.selected_node_id = None
        if target_review.endpoint == "start":
            edge.start_node_id = None
            edge.start_connection_method = "unmatched"
        else:
            edge.end_node_id = None
            edge.end_connection_method = "unmatched"
        edge.connection_status = "unconnected"
        edge.approved = False

    topology, readiness = recompute_topology_metrics(topology, readiness)
    dataset_store.update_topology_and_readiness(dataset_id, topology, readiness)

    return UploadDatasetResponse(
        summary=summary,
        readiness=readiness,
        topology=topology,
    )
