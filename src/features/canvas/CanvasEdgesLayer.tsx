import { useI18n } from "@/lib/i18n";
import { resolveAction } from "@/lib/shortcuts";
import { useClips } from "@/store/useClipStore";
import type { CanvasNode, CanvasEdge } from "@/types/clip";
import { edgePath, type Point } from "./math";

export function CanvasEdgesLayer({
  nodes,
  edges,
  link,
  onEdit,
}: {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  link?: { id: string; to: Point };
  onEdit: (edge: CanvasEdge) => void;
}) {
  const { t } = useI18n();
  const lookup = new Map(nodes.map((n) => [n.id, n]));
  const origin = (n: CanvasNode) => ({
    x: n.x + n.width,
    y: n.y + n.height / 2,
  });
  const source = link && lookup.get(link.id);
  return (
    <svg className="cv-links" width="1" height="1">
      {edges.map((edge) => {
        const a = lookup.get(edge.sourceNodeId);
        const b = lookup.get(edge.targetNodeId);
        if (!a || !b) return null;
        const from = origin(a);
        const to = { x: b.x, y: b.y + b.height / 2 };
        const d = edgePath(from, to);
        return (
          <g
            key={edge.id}
            onClick={() => onEdit(edge)}
            role="button"
            tabIndex={0}
            aria-label={t("Edit connection", "编辑连线", "編輯連線")}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.defaultPrevented &&
                !e.nativeEvent.isComposing &&
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey &&
                !e.shiftKey &&
                !resolveAction(
                  useClips.getState().settings,
                  e.nativeEvent,
                  "canvas",
                )
              ) {
                e.preventDefault();
                onEdit(edge);
              }
            }}
          >
            <title>
              {t(
                "Edit or remove connection",
                "编辑或移除连线",
                "編輯或移除連線",
              )}
            </title>
            <path className="cv-link-hit" d={d} />
            <path className="cv-line" d={d} />
            <circle cx={to.x} cy={to.y} r={3} />
            {edge.label && (
              <text x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 6}>
                {edge.label}
              </text>
            )}
          </g>
        );
      })}
      {link && source && (
        <path
          className="cv-line cv-temp"
          d={edgePath(origin(source), link.to)}
        />
      )}
    </svg>
  );
}
