import type { SpatialGraphEdge, SpatialGraphNode } from '../../../services/api';

export interface PositionedNode extends SpatialGraphNode {
  px: number;
  py: number;
  boxW: number;
  boxH: number;
}

export function layoutGraphNodes(
  nodes: SpatialGraphNode[],
  edges: SpatialGraphEdge[],
  kind: 'TREE' | 'GRAPH',
  canvasW: number,
  canvasH: number
): PositionedNode[] {
  if (nodes.length === 0) return [];

  const padX = 76;
  const padY = 44;
  const usableW = canvasW - padX * 2;
  const usableH = canvasH - padY * 2;
  const rawCoords = new Map<string, { x: number; y: number }>();

  const allHaveCoords = nodes.every(
    (n) => typeof n.x === 'number' && Number.isFinite(n.x) && typeof n.y === 'number' && Number.isFinite(n.y)
  );

  if (allHaveCoords) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    nodes.forEach((n) => {
      minX = Math.min(minX, n.x as number);
      maxX = Math.max(maxX, n.x as number);
      minY = Math.min(minY, n.y as number);
      maxY = Math.max(maxY, n.y as number);
    });
    const treatAsPercent = minX >= 0 && maxX <= 100 && minY >= 0 && maxY <= 100;
    nodes.forEach((n) => {
      const rx = n.x as number;
      const ry = n.y as number;
      const nx = treatAsPercent
        ? padX + (rx / 100) * usableW
        : maxX === minX
        ? canvasW / 2
        : padX + ((rx - minX) / (maxX - minX)) * usableW;
      const ny = treatAsPercent
        ? padY + (ry / 100) * usableH
        : maxY === minY
        ? canvasH / 2
        : padY + ((ry - minY) / (maxY - minY)) * usableH;
      rawCoords.set(n.id, { x: nx, y: ny });
    });
  } else if (kind === 'TREE') {
    const inDeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));
    const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
    edges.forEach((e) => {
      if (adj.has(e.from) && inDeg.has(e.to)) {
        adj.get(e.from)!.push(e.to);
        inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
      }
    });
    const roots = nodes.filter((n) => (inDeg.get(n.id) || 0) === 0).map((n) => n.id);
    if (roots.length === 0) roots.push(nodes[0].id);

    const depth = new Map<string, number>();
    const queue: string[] = [];
    roots.forEach((id) => {
      depth.set(id, 0);
      queue.push(id);
    });
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const curD = depth.get(cur) || 0;
      for (const nxt of adj.get(cur) || []) {
        if (!depth.has(nxt)) {
          depth.set(nxt, curD + 1);
          queue.push(nxt);
        }
      }
    }

    let maxD = 0;
    const levels = new Map<number, SpatialGraphNode[]>();
    nodes.forEach((n) => {
      const d = depth.get(n.id) || 0;
      maxD = Math.max(maxD, d);
      const list = levels.get(d) || [];
      list.push(n);
      levels.set(d, list);
    });

    levels.forEach((list, d) => {
      const y = maxD === 0 ? canvasH / 2 : padY + (d / maxD) * usableH;
      list.forEach((n, idx) => {
        const x = list.length === 1 ? canvasW / 2 : padX + ((idx + 0.5) / list.length) * usableW;
        rawCoords.set(n.id, { x, y });
      });
    });
  } else {
    const cx = canvasW / 2;
    const cy = canvasH / 2;
    const rx = usableW * 0.42;
    const ry = usableH * 0.42;
    nodes.forEach((n, idx) => {
      if (typeof n.x === 'number' && Number.isFinite(n.x) && typeof n.y === 'number' && Number.isFinite(n.y)) {
        rawCoords.set(n.id, {
          x: padX + (Math.max(0, Math.min(100, n.x)) / 100) * usableW,
          y: padY + (Math.max(0, Math.min(100, n.y)) / 100) * usableH,
        });
      } else if (nodes.length === 1) {
        rawCoords.set(n.id, { x: cx, y: cy });
      } else {
        const angle = (idx / nodes.length) * Math.PI * 2 - Math.PI / 2;
        rawCoords.set(n.id, { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry });
      }
    });
  }

  return nodes.map((n) => {
    const pt = rawCoords.get(n.id) || { x: canvasW / 2, y: canvasH / 2 };
    const textLen = Math.max((n.label || '').length, (n.sublabel || '').length * 0.85);
    return {
      ...n,
      px: pt.x,
      py: pt.y,
      boxW: Math.max(54, Math.min(148, textLen * 8.2 + 24)),
      boxH: n.sublabel ? 44 : 32,
    };
  });
}
