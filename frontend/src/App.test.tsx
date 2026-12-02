import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { NAV_ITEMS } from "@/config/navigation";

function mockHealthOk() {
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("/api/network/model")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            active_model: {
              readiness: {
                model_id: "sample_demo",
                model_name: "Mysuru Sample Zone (Simulated)",
                is_sample: true,
                uploaded_at_utc: "2026-12-01T00:00:00Z",
                uploaded_by: null,
                flow_units: "LPS",
                headloss_formula: "H-W",
                coordinate_system_hint: "wgs84",
                junction_count: 1,
                pipe_count: 1,
                valve_count: 0,
                reservoir_count: 1,
                pump_count: 0,
                facility_count: 0,
                simulation_engine: "AquaPilot Solver",
                wntr_available: false,
                is_simulatable: true,
                connected_components: 1,
                disconnected_junctions: [],
                missing_fields: [],
                warnings: [],
              },
              reservoirs: [{ id: "R-01", label: "R-01", source_type: "reservoir", head_m: 60, x: 76.63, y: 12.31 }],
              junctions: [{ id: "J-101", label: "J-101", elevation_m: 15, demand_lps: 5, x: 76.64, y: 12.31, is_valve_chamber: false, has_missing_attributes: [] }],
              pipes: [{ id: "P-101", start_node: "R-01", end_node: "J-101", length_m: 400, diameter_mm: 300, roughness: 120, status: "Open", has_missing_attributes: [] }],
              valves: [],
              facilities: [],
            },
            baseline: null,
            available_models: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    }
    if (url.includes("/api/network-data")) {
      return Promise.resolve(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }
    return Promise.resolve(
      new Response(
        JSON.stringify({
          status: "ok",
          service: "aquapilot-backend",
          version: "0.1.0",
          environment: "development",
          timestamp_utc: "2026-12-01T05:30:00Z",
          simulation_engine_ready: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
  });
}

describe("AquaPilot Phase 1 Frontend", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Water Network Overview with 4 KPIs, Needs Your Attention, and live backend status", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Water Network Overview" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/DEMO ENVIRONMENT/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Active Incidents")).toBeInTheDocument();
    expect(screen.getByText("Suspected Bursts")).toBeInTheDocument();
    expect(screen.getByText("Open Engineer Work Orders")).toBeInTheDocument();
    expect(screen.getByText("Network Health")).toBeInTheDocument();
    expect(screen.getByText("Needs Your Attention")).toBeInTheDocument();
    expect(screen.getByText("Quick Actions")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Work Orders & Repairs/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Engineer Management/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Open alert notifications")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API Connected · v0\.1\.0/i)).toBeInTheDocument();
    });
  });

  it("reports API Disconnected accurately when backend is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new Error("Failed to fetch"),
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("API Disconnected")).toBeInTheDocument();
    });
  });

  it("navigates to Network Map and inspects asset P-104", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/network-map"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Network Map & Asset Explorer" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pipe ID: P-104")).toBeInTheDocument();
    expect(screen.getByText("Ductile Iron")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API Connected · v0\.1\.0/i)).toBeInTheDocument();
    });
  });

  it("displays Decision Arena strategies and critical facility constraint rejection", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getAllByRole("link", { name: /Compare Response Strategies/i })[0]);

    expect(
      screen.getByRole("heading", { name: "Decision Arena" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("DO NOTHING").length).toBeGreaterThan(0);
    expect(screen.getAllByText("NEAREST SUITABLE VALVE").length).toBeGreaterThan(0);
    expect(screen.getAllByText("AQUAPILOT RECOMMENDATION").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(
        /Rejected — Critical facility pressure constraint violated/i,
      ).length,
    ).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByText(/API Connected · v0\.1\.0/i)).toBeInTheDocument();
    });
  });

  it("acknowledges an alert in local frontend state", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/alerts"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    const ackBtn = screen.getByRole("button", {
      name: /Acknowledge Alert \(Demo\)/i,
    });
    fireEvent.click(ackBtn);

    expect(
      screen.queryByRole("button", { name: /Acknowledge Alert \(Demo\)/i }),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API Connected · v0\.1\.0/i)).toBeInTheDocument();
    });
  });

  it("opens the Upload .inp modal from Network Map", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/network-map"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    const uploadButtons = screen.getAllByRole("button", {
      name: /Upload \.inp/i,
    });
    fireEvent.click(uploadButtons[0]);

    expect(
      screen.getByRole("dialog", { name: /Stage EPANET \.inp file/i }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API Connected · v0\.1\.0/i)).toBeInTheDocument();
    });
  });

  it("renders Network Data Intelligence and allows switching Network Map to an imported GIS dataset", async () => {
    const sampleSummary = {
      dataset_id: "gis-test01",
      dataset_name: "Test GeoJSON Pipes",
      created_at_utc: "2026-12-01T12:00:00Z",
      spatial_tolerance_m: 1.5,
      coordinate_system: "EPSG:4326",
      bounds_wgs84: [76.64, 12.3, 76.642, 12.302],
      bounds_raw: null,
      files: [],
      layers: [],
      total_features: 1,
      pipeline_count: 1,
      node_count: 2,
      valve_count: 0,
      pump_count: 0,
      warnings: [],
    };
    const sampleBundle = {
      summary: sampleSummary,
      readiness: {
        dataset_id: "gis-test01",
        dataset_name: "Test GeoJSON Pipes",
        files_processed_count: 1,
        files_rejected_count: 0,
        layers_detected: ["pipes"],
        feature_counts_by_layer: { pipes: 1 },
        pipeline_count: 1,
        valve_count: 0,
        pump_count: 0,
        reservoir_tank_count: 0,
        junction_count_source: 2,
        junction_count_inferred: 0,
        confirmed_connections: 1,
        inferred_connections: 0,
        ambiguous_connections: 0,
        disconnected_pipe_ends: 0,
        disconnected_components: 1,
        duplicate_asset_ids: [],
        missing_pipe_ids: 0,
        missing_diameters: 0,
        missing_materials: 0,
        unknown_crs_layers: [],
        invalid_geometries: 0,
        fields_requiring_manual_mapping: [],
        field_statuses: [],
        can_analyse_now: [],
        additional_info_required: [],
        limitations_notice: "Demo notice",
      },
      topology: {
        dataset_id: "gis-test01",
        dataset_name: "Test GeoJSON Pipes",
        coordinate_system: "EPSG:4326",
        bounds_wgs84: [76.64, 12.3, 76.642, 12.302],
        bounds_raw: null,
        spatial_tolerance_m: 1.5,
        nodes: [
          {
            id: "J-1",
            label: "J-1",
            node_type: "junction",
            source_layer: "pipes",
            source_id: "J-1",
            lon: 76.64,
            lat: 12.3,
            raw_x: null,
            raw_y: null,
            elevation: null,
            provenance: "source",
            attributes: {},
          },
          {
            id: "J-2",
            label: "J-2",
            node_type: "junction",
            source_layer: "pipes",
            source_id: "J-2",
            lon: 76.642,
            lat: 12.302,
            raw_x: null,
            raw_y: null,
            elevation: null,
            provenance: "source",
            attributes: {},
          },
        ],
        edges: [
          {
            id: "GIS-P-99",
            source_id: "GIS-P-99",
            id_missing: false,
            source_layer: "pipes",
            start_node_id: "J-1",
            end_node_id: "J-2",
            connection_status: "confirmed",
            start_connection_method: "explicit_id",
            end_connection_method: "explicit_id",
            approved: true,
            length_m: 310,
            length_status: "computed_metric",
            diameter_mm: 250,
            material: "Ductile Iron",
            roughness: null,
            coordinates: [
              [76.64, 12.3],
              [76.642, 12.302],
            ],
            coordinate_system: "EPSG:4326",
            attributes: {},
          },
        ],
        assets: [],
        disconnected_component_count: 1,
        candidate_reviews: [],
        warnings: [],
      },
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/network-data")) {
        return Promise.resolve(
          new Response(JSON.stringify([sampleSummary]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/api/network-data/gis-test01/summary")) {
        return Promise.resolve(
          new Response(JSON.stringify(sampleSummary), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/api/network-data/gis-test01/readiness")) {
        return Promise.resolve(
          new Response(JSON.stringify(sampleBundle.readiness), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/api/network-data/gis-test01/topology")) {
        return Promise.resolve(
          new Response(JSON.stringify(sampleBundle.topology), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/network-map"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    const switcher = await screen.findByLabelText("Select map dataset source");
    await waitFor(() => {
      expect(screen.getByText(/Imported GIS · Test GeoJSON Pipes/i)).toBeInTheDocument();
    });

    fireEvent.change(switcher, { target: { value: "gis-test01" } });

    await waitFor(() => {
      expect(screen.getByText("GIS-P-99")).toBeInTheDocument();
    });
  });

  it("renders Network Data Intelligence with GIS format support and empty state", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/network-data"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Network Data Intelligence" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No Imported GIS Dataset Selected/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Drag & drop GIS \/ tabular infrastructure files here/i),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API Connected · v0\.1\.0/i)).toBeInTheDocument();
    });
  });

  it("redirects unauthenticated /authority access to /authority/login", async () => {
    mockHealthOk();
    sessionStorage.clear();

    render(
      <MemoryRouter initialEntries={["/authority"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Authority Login" }),
      ).toBeInTheDocument();
    });
  });

  it("renders Authority Dashboard Engineer Management tab when authenticated", async () => {
    sessionStorage.setItem("aquapilot_authority_token", "fake.token");
    sessionStorage.setItem("aquapilot_authority_user", "authority");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/authority/complaints")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              summary: {
                total_complaints: 0,
                newly_submitted: 0,
                under_review: 0,
                assigned_work_orders: 0,
                resolved_complaints: 0,
              },
              complaints: [],
              engineer_records_available: false,
              engineer_records_notice: "No active engineers",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/api/authority/engineers")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/authority"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    const engTab = await screen.findByRole("button", {
      name: /Engineer Management/i,
    });
    fireEvent.click(engTab);

    expect(
      await screen.findByText("Registered Municipal Engineers"),
    ).toBeInTheDocument();
    sessionStorage.clear();
  });

  it("redirects unauthenticated /engineer access to /engineer/login and renders authenticated /engineer dashboard", async () => {
    mockHealthOk();
    sessionStorage.clear();

    const r1 = render(
      <MemoryRouter initialEntries={["/engineer"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Engineer Login" }),
      ).toBeInTheDocument();
    });
    r1.unmount();

    sessionStorage.setItem("aquapilot_engineer_token", "eng.token");
    sessionStorage.setItem("aquapilot_engineer_id", "ENG-0001");
    sessionStorage.setItem("aquapilot_engineer_name", "A. Deshmukh");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/engineer/dashboard")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              engineer: {
                engineer_id: "ENG-0001",
                full_name: "A. Deshmukh",
                contact_number: "9900011122",
                specialisation: "Pipeline Repair",
                working_zone: "Central Zone",
                availability: "Assigned",
                is_active: true,
                active_workload: 1,
                created_at_utc: "2026-12-01T10:00:00Z",
                updated_at_utc: "2026-12-01T10:00:00Z",
              },
              summary: {
                total_assigned: 1,
                pending_acceptance: 1,
                accepted: 0,
                in_progress: 0,
                completed_awaiting_verification: 0,
              },
              work_orders: [
                {
                  work_order_id: "WO-2026-0001",
                  complaint_tracking_id: "AQP-111222",
                  engineer_id: "ENG-0001",
                  engineer_name: "A. Deshmukh",
                  engineer_specialisation: "Pipeline Repair",
                  engineer_zone: "Central Zone",
                  priority: "High",
                  instructions: "Verify curb leak.",
                  deadline_utc: "2026-12-02T14:00",
                  assigned_at_utc: "2026-12-01T11:00:00Z",
                  assigned_by: "authority",
                  status: "Pending Acceptance",
                  accepted_at_utc: null,
                  declined_at_utc: null,
                  decline_reason: null,
                  decline_explanation: null,
                  issue_type: "Water pipeline leakage",
                  location_text: "Main Road",
                  complaint_description: "Water leaking",
                  has_photo: false,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ status: "ok", service: "aquapilot-backend", version: "0.1.0", environment: "development", timestamp_utc: "2026-12-01T05:30:00Z", simulation_engine_ready: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    render(
      <MemoryRouter initialEntries={["/engineer"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByText("WO-2026-0001")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Accept Work Order/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Decline Work Order/i }),
    ).toBeInTheDocument();
    sessionStorage.clear();
  });

  it("renders public /report and /track routes without login", async () => {
    mockHealthOk();

    const r1 = render(
      <MemoryRouter initialEntries={["/report"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Report a Water Issue" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Use GPS Location/i }),
    ).toBeInTheDocument();
    r1.unmount();

    render(
      <MemoryRouter initialEntries={["/track"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Track Your Complaint" }),
    ).toBeInTheDocument();
  });

  it("renders every navigation module route without errors", async () => {
    mockHealthOk();

    for (const item of NAV_ITEMS) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[item.to]}>
          <AppRoutes />
        </MemoryRouter>,
      );
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
      if (!item.to.startsWith("/authority")) {
        await waitFor(() => {
          expect(screen.getByText(/API Connected · v0\.1\.0/i)).toBeInTheDocument();
        });
      }
      unmount();
    }
  }, 15000);

  it("renders Checkpoint 5 repair gate lock and Raise Blocker workflow on /engineer", async () => {
    sessionStorage.setItem("aquapilot_engineer_token", "fake-eng-jwt");
    sessionStorage.setItem("aquapilot_engineer_id", "ENG-0001");
    sessionStorage.setItem("aquapilot_engineer_name", "A. Deshmukh");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/engineer/dashboard")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              engineer: {
                engineer_id: "ENG-0001",
                full_name: "A. Deshmukh",
                contact_number: "9900011122",
                specialisation: "Pipeline Repair",
                working_zone: "Central Zone",
                availability: "Assigned",
                is_active: true,
                active_workload: 1,
                created_at_utc: "2026-12-01T10:00:00Z",
                updated_at_utc: "2026-12-01T10:00:00Z",
              },
              summary: {
                total_assigned: 1,
                pending_acceptance: 0,
                accepted: 0,
                in_progress: 1,
                completed_awaiting_verification: 0,
              },
              work_orders: [
                {
                  work_order_id: "WO-2026-0002",
                  complaint_tracking_id: "AQP-334455",
                  engineer_id: "ENG-0001",
                  engineer_name: "A. Deshmukh",
                  engineer_specialisation: "Pipeline Repair",
                  engineer_zone: "Central Zone",
                  priority: "High",
                  instructions: "Verify collar leak.",
                  deadline_utc: "2026-12-02T14:00",
                  assigned_at_utc: "2026-12-01T11:00:00Z",
                  assigned_by: "authority",
                  status: "Awaiting Repair Approval",
                  accepted_at_utc: "2026-12-01T11:05:00Z",
                  declined_at_utc: null,
                  decline_reason: null,
                  decline_explanation: null,
                  identified_issue: "Suspected pipeline leakage",
                  inspection_observations: "Seepage around collar pit.",
                  repair_authorisation_status: "Pending",
                  photos: [],
                  blockers: [],
                  issue_type: "Water pipeline leakage",
                  location_text: "Main Road",
                  complaint_description: "Water leaking",
                  has_photo: false,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/engineer"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByText("WO-2026-0002")).toBeInTheDocument();
    expect(
      screen.getByText(/Checkpoint 5: Repair \/ Valve-Isolation Authorisation/i),
    ).toBeInTheDocument();
    const startRepairBtn = screen.getByRole("button", {
      name: /Start Repair Execution/i,
    });
    expect(startRepairBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Raise Blocker/i }));
    expect(
      await screen.findByRole("dialog", { name: /Raise Field Blocker/i }),
    ).toBeInTheDocument();
    sessionStorage.clear();
  });

  it("renders read-only field inspection and blocker details inside /authority work order modal", async () => {
    sessionStorage.setItem("aquapilot_authority_token", "fake-auth-jwt");
    sessionStorage.setItem("aquapilot_authority_user", "authority");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/authority/complaints")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              summary: {
                total_complaints: 1,
                newly_submitted: 0,
                under_review: 0,
                assigned_work_orders: 1,
                resolved_complaints: 0,
              },
              complaints: [
                {
                  tracking_id: "AQP-778899",
                  issue_type: "Water pipeline leakage",
                  location_text: "Kuvempunagar Main",
                  latitude: null,
                  longitude: null,
                  description: "Side walk seepage.",
                  contact_number: null,
                  has_photo: false,
                  photo_filename: null,
                  status: "Assigned",
                  priority: "High",
                  recommended_priority: "High",
                  recommendation_reason: "High urgency.",
                  authority_notes: null,
                  work_order_id: "WO-2026-0009",
                  work_order_status: "Repair in Progress",
                  assigned_engineer_id: "ENG-0001",
                  assigned_engineer_name: "A. Deshmukh",
                  assigned_at_utc: "2026-12-01T11:00:00Z",
                  created_at_utc: "2026-12-01T10:30:00Z",
                  updated_at_utc: "2026-12-01T12:00:00Z",
                },
              ],
              notifications: [],
              engineer_records_available: true,
              engineer_records_notice: "",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/api/authority/engineers")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/api/authority/work-orders/WO-2026-0009")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              work_order_id: "WO-2026-0009",
              complaint_tracking_id: "AQP-778899",
              engineer_id: "ENG-0001",
              engineer_name: "A. Deshmukh",
              engineer_specialisation: "Pipeline Repair",
              engineer_zone: "Central Zone",
              priority: "High",
              instructions: "Clamp service saddle.",
              deadline_utc: "2026-12-03T12:00",
              assigned_at_utc: "2026-12-01T11:00:00Z",
              assigned_by: "authority",
              status: "Repair in Progress",
              accepted_at_utc: "2026-12-01T11:05:00Z",
              declined_at_utc: null,
              decline_reason: null,
              decline_explanation: null,
              identified_issue: "Confirmed pipeline leakage",
              inspection_observations: "Hairline crack found at service ferrule.",
              repair_authorisation_status: "Granted",
              repair_authorised_at_utc: "2026-12-01T12:00:00Z",
              repair_authorised_by: "authority",
              repair_description: "Fitted stainless steel split clamp.",
              materials_used: "110mm SS clamp",
              photos: [],
              blockers: [
                {
                  blocker_id: "BLK-12345678",
                  work_order_id: "WO-2026-0009",
                  complaint_tracking_id: "AQP-778899",
                  engineer_id: "ENG-0001",
                  engineer_name: "A. Deshmukh",
                  reason: "Additional team required",
                  note: "Traffic marshalling required on arterial road.",
                  photo_id: null,
                  created_at_utc: "2026-12-01T12:15:00Z",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/authority"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByText("AQP-778899")).toBeInTheDocument();
    fireEvent.click(screen.getByText("AQP-778899"));
    fireEvent.click(await screen.findByRole("button", { name: /View Work Order/i }));

    expect(
      await screen.findByText(/Hairline crack found at service ferrule\./i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Additional team required/i)).toBeInTheDocument();
    expect(screen.getByText(/110mm SS clamp/i)).toBeInTheDocument();
    sessionStorage.clear();
  });

  it("renders Authority Verification & Closure panel actions and Engineer rework alert", async () => {
    sessionStorage.setItem("aquapilot_authority_token", "fake-auth-jwt");
    sessionStorage.setItem("aquapilot_authority_user", "authority");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/authority/complaints")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              summary: {
                total_complaints: 1,
                newly_submitted: 0,
                under_review: 0,
                assigned_work_orders: 1,
                resolved_complaints: 0,
              },
              complaints: [],
              notifications: [],
              engineer_records_available: true,
              engineer_records_notice: "",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/api/authority/engineers")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/api/authority/work-orders")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                work_order_id: "WO-2026-0011",
                complaint_tracking_id: "AQP-551122",
                engineer_id: "ENG-0001",
                engineer_name: "A. Deshmukh",
                engineer_specialisation: "Pipeline Repair",
                engineer_zone: "North Zone",
                priority: "High",
                instructions: "Replace tee clamp.",
                deadline_utc: "2026-12-04T10:00",
                assigned_at_utc: "2026-12-01T09:00:00Z",
                assigned_by: "authority",
                status: "Repair Submitted",
                accepted_at_utc: "2026-12-01T09:10:00Z",
                declined_at_utc: null,
                decline_reason: null,
                decline_explanation: null,
                identified_issue: "Confirmed pipeline leakage",
                inspection_observations: "Collar leak confirmed.",
                repair_authorisation_status: "Granted",
                repair_authorised_at_utc: "2026-12-01T10:00:00Z",
                repair_authorised_by: "authority",
                repair_description: "Fitted stainless clamp and backfilled.",
                materials_used: "110mm SS clamp",
                repair_submitted_at_utc: "2026-12-01T11:30:00Z",
                photos: [],
                blockers: [],
                issue_type: "Water pipeline leakage",
                location_text: "Gokulam 2nd Stage",
                complaint_description: "Roadside water leak.",
                has_photo: false,
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/authority"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    const verifyTab = await screen.findByRole("button", {
      name: /Verification & Closure/i,
    });
    fireEvent.click(verifyTab);

    expect(
      await screen.findByText(/Fitted stainless clamp and backfilled\./i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Approve and Close/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Request Rework/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Keep Under Review/i }),
    ).toBeInTheDocument();
    sessionStorage.clear();
  });

  it("renders public /track status progression and chronological timeline without private details", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/complaints/AQP-889900")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              tracking_id: "AQP-889900",
              issue_type: "Water pipeline leakage",
              location_text: "Saraswathipuram 4th Main",
              description: "Joint seepage near curb.",
              has_photo: false,
              status: "Assigned",
              public_status: "Awaiting Verification",
              latest_update:
                "Repair completed and awaiting verification — Repair work has been completed.",
              priority: "High",
              work_order_id: "WO-2026-0021",
              work_order_progress: "Repair completed, awaiting verification",
              timeline: [
                {
                  event_id: "EVT-01",
                  public_title: "Complaint received",
                  public_detail: "Logged for review.",
                  created_at_utc: "2026-12-01T08:00:00Z",
                },
                {
                  event_id: "EVT-02",
                  public_title: "Field engineer assigned",
                  public_detail: "Field crew assigned.",
                  created_at_utc: "2026-12-01T09:00:00Z",
                },
                {
                  event_id: "EVT-03",
                  public_title: "Repair completed and awaiting verification",
                  public_detail: "Repair work has been completed.",
                  created_at_utc: "2026-12-01T11:30:00Z",
                },
              ],
              created_at_utc: "2026-12-01T08:00:00Z",
              updated_at_utc: "2026-12-01T11:30:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/track?id=AQP-889900"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByText("AQP-889900")).toBeInTheDocument();
    expect(screen.getByText(/Complaint Status Timeline/i)).toBeInTheDocument();
    expect(screen.getByText(/Field engineer assigned/i)).toBeInTheDocument();
    expect(
      screen.getByText(/WO-2026-0021 · Repair completed, awaiting verification/i),
    ).toBeInTheDocument();
  });

  it("renders /network interactive map and Scenario A/B/C valve isolation comparison", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/network/model")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              active_model: {
                readiness: {
                  model_id: "sample_demo",
                  model_name: "Mysuru Sample Zone (Simulated)",
                  is_sample: true,
                  uploaded_at_utc: "2026-12-01T00:00:00Z",
                  uploaded_by: null,
                  flow_units: "LPS",
                  headloss_formula: "H-W",
                  coordinate_system_hint: "wgs84",
                  junction_count: 2,
                  pipe_count: 1,
                  valve_count: 3,
                  reservoir_count: 2,
                  pump_count: 0,
                  facility_count: 1,
                  simulation_engine: "AquaPilot Steady-State Hazen-Williams Solver (numpy)",
                  wntr_available: false,
                  is_simulatable: true,
                  connected_components: 1,
                  disconnected_junctions: [],
                  missing_fields: [],
                  warnings: ["WNTR unavailable; using built-in solver."],
                },
                reservoirs: [
                  { id: "R-01", label: "R-01", source_type: "reservoir", head_m: 58, x: 76.631, y: 12.318 },
                  { id: "R-02", label: "R-02", source_type: "reservoir", head_m: 54, x: 76.661, y: 12.316 },
                ],
                junctions: [
                  { id: "J-104", label: "J-104", elevation_m: 16, demand_lps: 8.5, x: 76.646, y: 12.309, is_valve_chamber: false, has_missing_attributes: [] },
                  { id: "J-106", label: "J-106", elevation_m: 16.5, demand_lps: 11, x: 76.654, y: 12.307, is_valve_chamber: false, has_missing_attributes: [] },
                ],
                pipes: [
                  { id: "P-107", start_node: "J-104", end_node: "J-106", length_m: 450, diameter_mm: 225, roughness: 115, status: "Open", has_missing_attributes: [] },
                ],
                valves: [
                  { id: "V-104", start_node: "J-104", end_node: "J-106", diameter_mm: 225, valve_type: "TCV", setting: 0, status: "Open", is_bypass: false },
                  { id: "V-107", start_node: "J-104", end_node: "J-106", diameter_mm: 225, valve_type: "TCV", setting: 0, status: "Open", is_bypass: false },
                  { id: "V-BYPASS-1", start_node: "R-02", end_node: "J-106", diameter_mm: 200, valve_type: "TCV", setting: 0, status: "Closed", is_bypass: true },
                ],
                facilities: [
                  { id: "FAC-HOSP", name: "District General Hospital", node_id: "J-106", category: "Hospital", min_pressure_m: 18 },
                ],
              },
              baseline: null,
              available_models: [
                {
                  model_id: "sample_demo",
                  model_name: "Mysuru Sample Zone (Simulated)",
                  is_sample: true,
                  uploaded_at_utc: "2026-12-01T00:00:00Z",
                  uploaded_by: null,
                  flow_units: "LPS",
                  headloss_formula: "H-W",
                  coordinate_system_hint: "wgs84",
                  junction_count: 2,
                  pipe_count: 1,
                  valve_count: 3,
                  reservoir_count: 2,
                  pump_count: 0,
                  facility_count: 1,
                  simulation_engine: "AquaPilot Solver",
                  wntr_available: false,
                  is_simulatable: true,
                  connected_components: 1,
                  disconnected_junctions: [],
                  missing_fields: [],
                  warnings: [],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("/api/network/simulate")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              model_id: "sample_demo",
              model_name: "Mysuru Sample Zone (Simulated)",
              is_sample: true,
              suspected_pipe_id: "P-107",
              simulation_engine: "AquaPilot Steady-State Hazen-Williams Solver (numpy)",
              provenance_notice: "SIMULATED — Advisory Decision Intelligence Only",
              baseline: {
                scenario_id: "baseline",
                title: "Normal Baseline",
                subtitle: "Normal operating topology.",
                provenance: "simulated",
                feasible: true,
                unfeasible_reason: null,
                converged: true,
                closed_valve_ids: [],
                opened_valve_ids: [],
                isolated_pipe_ids: [],
                affected_junction_ids: [],
                unserved_junction_ids: [],
                low_pressure_junction_ids: [],
                total_demand_lps: 19.5,
                delivered_demand_lps: 19.5,
                supply_availability_pct: 100,
                estimated_leak_loss_lps: 0,
                min_pressure_m: 38.2,
                avg_pressure_m: 39.5,
                max_flow_change_lps: 0,
                node_results: [],
                pipe_results: [],
                facility_impacts: [],
                warnings: [],
              },
              scenario_a_do_nothing: {
                scenario_id: "scenario_a",
                title: "Scenario A: Do Nothing",
                subtitle: "Leave P-107 uncontained.",
                provenance: "simulated",
                feasible: true,
                unfeasible_reason: null,
                converged: true,
                closed_valve_ids: [],
                opened_valve_ids: [],
                isolated_pipe_ids: [],
                affected_junction_ids: ["J-106"],
                unserved_junction_ids: [],
                low_pressure_junction_ids: ["J-106"],
                total_demand_lps: 19.5,
                delivered_demand_lps: 19.5,
                supply_availability_pct: 100,
                estimated_leak_loss_lps: 24.4,
                min_pressure_m: 15.1,
                avg_pressure_m: 24.0,
                max_flow_change_lps: 24.4,
                node_results: [],
                pipe_results: [],
                facility_impacts: [
                  {
                    facility_id: "FAC-HOSP",
                    facility_name: "District General Hospital",
                    node_id: "J-106",
                    min_required_pressure_m: 18,
                    simulated_pressure_m: 15.1,
                    supplied: true,
                    compliant: false,
                    status_label: "Below Min Pressure",
                  },
                ],
                warnings: [],
              },
              scenario_b_isolate_section: {
                scenario_id: "scenario_b",
                title: "Scenario B: Isolate Damaged Section",
                subtitle: "Close V-104 and V-107.",
                provenance: "simulated",
                feasible: true,
                unfeasible_reason: null,
                converged: true,
                closed_valve_ids: ["V-104", "V-107"],
                opened_valve_ids: [],
                isolated_pipe_ids: ["P-107"],
                affected_junction_ids: ["J-106"],
                unserved_junction_ids: ["J-106"],
                low_pressure_junction_ids: [],
                total_demand_lps: 19.5,
                delivered_demand_lps: 8.5,
                supply_availability_pct: 43.6,
                estimated_leak_loss_lps: 0,
                min_pressure_m: 39.1,
                avg_pressure_m: 39.1,
                max_flow_change_lps: 11.0,
                node_results: [],
                pipe_results: [],
                facility_impacts: [
                  {
                    facility_id: "FAC-HOSP",
                    facility_name: "District General Hospital",
                    node_id: "J-106",
                    min_required_pressure_m: 18,
                    simulated_pressure_m: 0,
                    supplied: false,
                    compliant: false,
                    status_label: "Supply Lost",
                  },
                ],
                warnings: [],
              },
              scenario_c_alternative_route: {
                scenario_id: "scenario_c",
                title: "Scenario C: Alternative Supply Route",
                subtitle: "Isolate P-107 and open V-BYPASS-1.",
                provenance: "simulated",
                feasible: true,
                unfeasible_reason: null,
                converged: true,
                closed_valve_ids: ["V-104", "V-107"],
                opened_valve_ids: ["V-BYPASS-1"],
                isolated_pipe_ids: ["P-107"],
                affected_junction_ids: [],
                unserved_junction_ids: [],
                low_pressure_junction_ids: [],
                total_demand_lps: 19.5,
                delivered_demand_lps: 19.5,
                supply_availability_pct: 100,
                estimated_leak_loss_lps: 0,
                min_pressure_m: 35.8,
                avg_pressure_m: 37.5,
                max_flow_change_lps: 11.0,
                node_results: [],
                pipe_results: [],
                facility_impacts: [
                  {
                    facility_id: "FAC-HOSP",
                    facility_name: "District General Hospital",
                    node_id: "J-106",
                    min_required_pressure_m: 18,
                    simulated_pressure_m: 35.8,
                    supplied: true,
                    compliant: true,
                    status_label: "Compliant",
                  },
                ],
                warnings: [],
              },
              recommended_scenario_id: "scenario_c",
              recommended_scenario_title: "Scenario C: Alternative Supply Route",
              recommendation_reason:
                "Opening V-BYPASS-1 stops 24.4 L/s loss and protects District General Hospital.",
              potentially_affected_areas: ["Direct isolation leaves J-106 unserved."],
              pressure_flow_observations: ["Leak loss reduced from 24.4 L/s to 0 L/s."],
              limitations_and_warnings: ["Simulated model output only."],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/network"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", {
        name: "Water Network Map & Hydraulic Simulation",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Interactive EPANET Water Network Map/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Simulation View/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Simulate Failure" }));

    expect(
      await screen.findByText(/Recommended Advisory Strategy/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Opening V-BYPASS-1 stops 24\.4 L\/s loss/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/District General Hospital/i).length).toBeGreaterThan(0);
  });

  it("renders unified /portal staff entry with Authority and Field Engineer role login flows", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/authority/login")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              access_token: "auth-jwt-123",
              token_type: "bearer",
              username: "authority",
              role: "authority",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/api/authority/complaints")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              summary: {
                total_complaints: 0,
                newly_submitted: 0,
                under_review: 0,
                assigned_work_orders: 0,
                resolved_complaints: 0,
              },
              complaints: [],
              notifications: [],
              engineer_records_available: false,
              engineer_records_notice: "",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/api/authority/engineers") || url.endsWith("/api/authority/work-orders")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/portal"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: /Municipal & Field Operations Access/i }),
    ).toBeInTheDocument();

    // Selecting Field Engineer displays Engineer Login form & quick demo dropdown auto-fills credentials
    fireEvent.click(screen.getByRole("button", { name: /Field Engineer/i }));
    expect(screen.getByRole("heading", { name: "Engineer Login" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Quick Demo Engineer/i), {
      target: { value: "eng-radhika" },
    });
    expect(screen.getByLabelText(/Engineer Name or ID/i)).toHaveValue("radhika");
    expect(screen.getByLabelText(/^Password/i)).toHaveValue("aquapilot-eng");

    // Selecting Authority displays Authority Login form, auto-fills demo profile & authenticates to /authority
    fireEvent.click(screen.getByRole("button", { name: /^Authority/i }));
    expect(screen.getByRole("heading", { name: "Authority Login" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Quick Demo Profile/i), {
      target: { value: "auth-commissioner" },
    });
    expect(screen.getByLabelText(/Username/i)).toHaveValue("authority");
    expect(screen.getByLabelText(/^Password/i)).toHaveValue("aquapilot-auth");
    fireEvent.click(
      screen.getByRole("button", { name: /Sign In to Authority Dashboard/i }),
    );

    expect(
      await screen.findByText(/AquaPilot · Municipal Authority Dashboard/i),
    ).toBeInTheDocument();
    sessionStorage.clear();
    unmount();
  });

  it("renders separate /public citizen portal without staff login options", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/public"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Report a Water Issue" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /Report an Issue/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Authority Login/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Engineer Login/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Internal Staff Portal/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Track Complaint/i }));
    expect(
      await screen.findByRole("heading", { name: "Track Your Complaint" }),
    ).toBeInTheDocument();
  });

  it("renders Engineer Sidebar items and Notifications tab on /engineer", async () => {
    sessionStorage.setItem("aquapilot_engineer_token", "fake-eng-jwt");
    sessionStorage.setItem("aquapilot_engineer_id", "ENG-0001");
    sessionStorage.setItem("aquapilot_engineer_name", "radhika");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/engineer/dashboard")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              engineer: {
                engineer_id: "ENG-0001",
                full_name: "radhika",
                contact_number: "9845000001",
                specialisation: "Pipeline Repair",
                working_zone: "Central Zone",
                availability: "Assigned",
                is_active: true,
                active_workload: 1,
                created_at_utc: "2026-12-01T00:00:00Z",
                updated_at_utc: "2026-12-01T00:00:00Z",
              },
              summary: {
                total_assigned: 1,
                pending_acceptance: 1,
                accepted: 0,
                in_progress: 0,
                completed_awaiting_verification: 0,
              },
              work_orders: [],
              notifications: [
                {
                  notification_id: "NTF-1",
                  event_type: "WORK_ORDER_ASSIGNED",
                  work_order_id: "WO-2026-0099",
                  complaint_tracking_id: "AQP-990011",
                  title: "New Work Order Assigned",
                  message: "Assigned WO-2026-0099 for Central Zone leak.",
                  is_read: false,
                  created_at_utc: "2026-12-01T10:00:00Z",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "aquapilot-backend",
            version: "0.1.0",
            environment: "development",
            timestamp_utc: "2026-12-01T05:30:00Z",
            simulation_engine_ready: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    render(
      <MemoryRouter initialEntries={["/engineer?tab=notifications"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "My Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My Work Orders" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Network" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Notifications" })).toBeInTheDocument();

    expect(
      await screen.findByText(/Engineer Notification Inbox/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/New Work Order Assigned/i),
    ).toBeInTheDocument();
    sessionStorage.clear();
  });

  it("renders Network Map View (OSM, city selector, layer toggles, portal links) and Monitoring View (virtual stream, CSV, dual graphs, table)", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/network"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByLabelText(/Select city or locality/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pumps" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reservoirs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Staff Portal \(\/portal\)/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Monitoring View/i }));
    expect(
      await screen.findByText(/0 Physical SCADA \/ IoT Sensors Connected/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Pressure Time-Series \(m\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Flow Time-Series \(L\/s\)/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start Virtual Stream/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upload Readings CSV/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Load Sample Demo Data/i })).toBeInTheDocument();
    expect(screen.getByText("Data Quality")).toBeInTheDocument();
  });
});
