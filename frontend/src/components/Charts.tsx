import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from "chart.js";
import { Bar, Doughnut, Line } from "react-chartjs-2";

ChartJS.register(
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
  Legend
);

// Shared brand palette for charts.
export const CHART_COLORS = {
  brand: "#6fb738",
  brandInk: "#4d8f28",
  accent: "#3a6bff",
  violet: "#8b7bff",
  teal: "#38d39f",
  amber: "#d7a13a",
  rose: "#e5533c",
  grid: "rgba(20,27,38,0.06)",
  tick: "#8b94a3",
};

/**
 * A circular score gauge (doughnut) — premium way to show a 0-100 score.
 */
export function ScoreGauge({
  value,
  label,
  color = CHART_COLORS.brand,
  size = 150,
}: {
  value: number;
  label?: string;
  color?: string;
  size?: number;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <Doughnut
        data={{
          labels: ["Score", "Remaining"],
          datasets: [
            {
              data: [v, 100 - v],
              backgroundColor: [color, "rgba(20,27,38,0.06)"],
              borderWidth: 0,
              circumference: 360,
            },
          ],
        }}
        options={{
          cutout: "76%",
          responsive: true,
          maintainAspectRatio: true,
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
        }}
      />
      <div
        style={{
          position: "absolute", inset: 0, display: "flex",
          flexDirection: "column", alignItems: "center", justifyContent: "center",
        }}
      >
        <span style={{ fontFamily: "Sora, sans-serif", fontSize: size * 0.26, fontWeight: 800, lineHeight: 1, color: "var(--ink)" }}>
          {Math.round(v)}
        </span>
        {label && <span style={{ fontSize: 11, color: "var(--muted)", marginTop: 2, fontWeight: 600 }}>{label}</span>}
      </div>
    </div>
  );
}

/**
 * A labelled horizontal progress bar — for coverage / breakdowns.
 */
export function ProgressRow({
  label,
  value,
  max = 100,
  suffix = "",
  color = CHART_COLORS.brand,
}: {
  label: string;
  value: number;
  max?: number;
  suffix?: string;
  color?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 5 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="muted" style={{ fontWeight: 600 }}>{Math.round(value)}{suffix}</span>
      </div>
      <div style={{ height: 8, borderRadius: 999, background: "var(--surface-3)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: color, transition: "width .5s cubic-bezier(.4,0,.2,1)" }} />
      </div>
    </div>
  );
}

/**
 * A compact doughnut for distribution/share (e.g. supported vs unsupported).
 */
export function DistributionDonut({
  segments,
  size = 150,
  centerLabel,
  centerValue,
}: {
  segments: { label: string; value: number; color: string }[];
  size?: number;
  centerLabel?: string;
  centerValue?: string | number;
}) {
  const total = segments.reduce((n, s) => n + s.value, 0);
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <Doughnut
        data={{
          labels: segments.map((s) => s.label),
          datasets: [
            {
              data: segments.map((s) => s.value),
              backgroundColor: segments.map((s) => s.color),
              borderWidth: 0,
            },
          ],
        }}
        options={{
          cutout: "70%",
          responsive: true,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (i) => {
                  const val = Number(i.raw) || 0;
                  const pct = total ? Math.round((val / total) * 100) : 0;
                  return ` ${i.label}: ${val} (${pct}%)`;
                },
              },
            },
          },
        }}
      />
      {(centerValue !== undefined || centerLabel) && (
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          {centerValue !== undefined && (
            <span style={{ fontFamily: "Sora, sans-serif", fontSize: size * 0.24, fontWeight: 800, lineHeight: 1 }}>{centerValue}</span>
          )}
          {centerLabel && <span style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>{centerLabel}</span>}
        </div>
      )}
    </div>
  );
}

interface TrendPt { label: string; units: number }
interface SurgePt { index: number; label: string; month: string; reason: string }

interface TrendPt { label: string; units: number }
interface SurgePt { index: number; label: string; month: string; reason: string }

export function SalesTrend({
  points,
  surges,
}: {
  points: TrendPt[];
  surges: SurgePt[];
}) {
  const surgeByIndex = new Map(surges.map((s) => [s.index, s]));
  const units = points.map((p) => p.units);
  return (
    <Line
      data={{
        labels: points.map((p) => p.label),
        datasets: [
          {
            label: "Est. weekly units",
            data: units,
            borderColor: "#6fb738",
            backgroundColor: "rgba(111,183,56,0.14)",
            fill: true,
            tension: 0.35,
            pointRadius: units.map((_, i) => (surgeByIndex.has(i) ? 7 : 2)),
            pointHoverRadius: units.map((_, i) => (surgeByIndex.has(i) ? 9 : 4)),
            pointBackgroundColor: units.map((_, i) =>
              surgeByIndex.has(i) ? "#e5533c" : "#6fb738"
            ),
          },
        ],
      }}
      options={{
        responsive: true,
        scales: {
          y: { grid: { color: "rgba(20,27,38,0.06)" }, ticks: { color: "#8b94a3" } },
          x: { grid: { display: false }, ticks: { color: "#8b94a3", maxRotation: 0, autoSkip: true } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const i = items[0]?.dataIndex ?? 0;
                const s = surgeByIndex.get(i);
                return s ? `📈 Surge · ${points[i]?.label}` : points[i]?.label ?? "";
              },
              label: (item) => `Est. units: ${item.formattedValue}`,
              afterBody: (items) => {
                const i = items[0]?.dataIndex ?? 0;
                const s = surgeByIndex.get(i);
                return s?.reason ? `Likely reason: ${s.reason}` : "";
              },
            },
          },
        },
      }}
    />
  );
}

const GRID = CHART_COLORS.grid;
const TICK = CHART_COLORS.tick;

export function ScoreBar({
  listingQuality,
  aiReadiness,
  projected,
}: {
  listingQuality: number;
  aiReadiness: number;
  projected: number;
}) {
  return (
    <Bar
      data={{
        labels: ["Listing quality", "AI-readiness", "Projected quality after fixes"],
        datasets: [
          {
            label: "Score (0-100)",
            data: [listingQuality, aiReadiness, projected],
            backgroundColor: ["#5b8cff", "#38d39f", "#8b7bff"],
            borderRadius: 6,
          },
        ],
      }}
      options={{
        responsive: true,
        scales: {
          y: { min: 0, max: 100, grid: { color: GRID }, ticks: { color: TICK } },
          x: { grid: { color: GRID }, ticks: { color: TICK } },
        },
        plugins: { legend: { display: false } },
      }}
    />
  );
}

export function CoverageChart({ coverage }: { coverage: Record<string, number> }) {
  const labels = Object.keys(coverage);
  // Use 0.9 for present (green), 0.5 for missing (red) so the bar is always
  // visible — a zero-value bar in Chart.js renders as invisible.
  return (
    <Bar
      data={{
        labels,
        datasets: [
          {
            label: "Present in your listing",
            data: labels.map((l) => (coverage[l] ? 0.9 : 0.5)),
            backgroundColor: labels.map((l) => (coverage[l] ? "#38d39f" : "#ff6b6b")),
            borderRadius: 6,
          },
        ],
      }}
      options={{
        responsive: true,
        indexAxis: "y" as const,
        scales: {
          x: { min: 0, max: 1, grid: { color: GRID }, ticks: { color: TICK, stepSize: 1 } },
          y: { grid: { color: GRID }, ticks: { color: TICK } },
        },
        plugins: { legend: { display: false } },
      }}
    />
  );
}
