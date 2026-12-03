import { useEffect, useRef } from "react";
import { Icon } from "./icons";
import { leaf, type Entry } from "./repository";

const positions = [
  [19, 19],
  [81, 19],
  [16, 50],
  [84, 50],
  [19, 81],
  [81, 81],
] as const;
const hues = ["#c7a5ff", "#80d8ca", "#94b8ff", "#e7ba8c", "#a7c5ee", "#d3a1bf"];

export function FolderMap({
  name,
  scope,
  entries,
  selected,
  onSelect,
}: {
  name: string;
  scope: string;
  entries: Entry[];
  selected: string;
  onSelect: (path: string) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const count = entries.length;
  useEffect(() => {
    const area = surface.current;
    const layer = canvas.current;
    if (!area || !layer) return;
    function draw() {
      if (!area || !layer) return;
      const { width: w, height: h } = area.getBoundingClientRect();
      const pixel = Math.min(window.devicePixelRatio || 1, 2);
      layer.width = Math.round(w * pixel);
      layer.height = Math.round(h * pixel);
      const c = layer.getContext("2d");
      if (!c) return;
      c.scale(pixel, pixel);
      for (const [i, [x, y]] of positions.slice(0, count).entries()) {
        const left = x < 50;
        const startX = w / 2 + (left ? -1 : 1) * 0.055 * w;
        const endX = (w * x) / 100,
          endY = (h * y) / 100;
        c.beginPath();
        c.moveTo(startX, h / 2);
        c.bezierCurveTo(
          (startX + endX) / 2,
          h / 2,
          (startX + endX) / 2,
          endY,
          endX,
          endY,
        );
        c.strokeStyle = hues[i] ?? "#aaa";
        c.globalAlpha = 0.64;
        c.lineWidth = 1.65;
        c.stroke();
      }
    }
    const observer = new ResizeObserver(draw);
    observer.observe(area);
    draw();
    return () => observer.disconnect();
  }, [count]);
  return (
    <div className="map-field" ref={surface}>
      <div className="wire-layer" aria-hidden="true">
        <canvas ref={canvas} />
      </div>
      <button
        type="button"
        className={`map-hub ${selected === scope ? "chosen" : ""}`}
        onClick={() => onSelect(scope)}
        aria-pressed={selected === scope}
      >
        <span className="hub-icon">
          <Icon name={scope ? "folder" : "repo"} size={23} />
        </span>
        <span>
          <small>{scope ? "FOLDER" : "REPOSITORY"}</small>
          <strong>{leaf(scope) || name}</strong>
        </span>
      </button>
      {entries.map((entry, i) => {
        const point = positions[i];
        if (!point) return null;
        return (
          <button
            type="button"
            key={entry.path}
            aria-pressed={selected === entry.path}
            className={`map-node ${selected === entry.path ? "chosen" : ""}`}
            style={{
              left: `${point[0]}%`,
              top: `${point[1]}%`,
              color: hues[i],
            }}
            onClick={() => onSelect(entry.path)}
          >
            <Icon
              name={entry.kind === "folder" ? "folder" : "file"}
              size={18}
            />
            <span>{leaf(entry.path)}</span>
          </button>
        );
      })}
    </div>
  );
}
