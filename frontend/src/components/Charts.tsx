import {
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
import { Bar, Line } from "react-chartjs-2";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
  Legend
);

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

const GRID = "rgba(255,255,255,0.08)";
const TICK = "#9aa0bd";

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
