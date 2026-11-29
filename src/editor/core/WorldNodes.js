// Read-only world layers. They are generated from map data or merged for rendering, so the editor
// can inspect and frame them but never treats them as independent editable objects.

export const WORLD_NODES = Object.freeze([
  {
    id: 'world:terrain',
    label: 'Terrain',
    icon: 'terrain',
    kind: 'generated',
    body: 'The terrain is generated from the map heightfield and carved by the road network. It is rebuilt from map data, not from the scene graph.',
  },
  {
    id: 'world:roads',
    label: 'Roads',
    icon: 'road',
    kind: 'generated',
    body: 'Road surfaces, barriers and the route splines come from the map road data. Edit the source map or the placement layer; the road mesh itself is generated.',
  },
  {
    id: 'world:water',
    label: 'Water',
    icon: 'water',
    kind: 'generated',
    body: 'The lake surface is a shader-driven view of the world water level. It has no editable transform of its own.',
  },
  {
    id: 'world:town',
    label: 'Merged town',
    icon: 'building',
    kind: 'merged',
    body: 'Every building is merged by material into a handful of meshes for rendering. The editor shows one proxy per authored placement instead, so edits stay per object.',
  },
  {
    id: 'world:vehicle',
    label: 'Vehicle (runtime)',
    icon: 'car',
    kind: 'runtime',
    body: 'The car is a runtime physics body, not a map placement. Use the Vehicle panel to tune it and Test Drive to feel the result.',
  },
]);

export function worldNode(id) {
  return WORLD_NODES.find((node) => node.id === id) ?? null;
}

export function worldNodeObject(game, id) {
  switch (id) {
    case 'world:terrain': return game.terrain?.group ?? null;
    case 'world:roads': return game.roads?.group ?? null;
    case 'world:water': return game.water?.group ?? null;
    case 'world:town': return game.landmarks?.group ?? null;
    case 'world:vehicle': return game.car?.model ?? game.car?.group ?? null;
    default: return null;
  }
}
