import { ReactFlow, Background, Controls } from '@xyflow/react'
import '@xyflow/react/dist/style.css'

type Member = {
  person_id: string
  display_name: string
  role: string | null
  generation: number
  parent_person_id: string | null
}

export default function FamilyTreeFlow({ members }: { members: Member[] }) {
  const byGen = new Map<number, Member[]>()
  for (const m of members) {
    byGen.set(m.generation, [...(byGen.get(m.generation) ?? []), m])
  }
  const gens = [...byGen.keys()].sort((a, b) => a - b)

  const nodes = gens.flatMap((gen, gi) =>
    (byGen.get(gen) ?? []).map((m, mi) => ({
      id: m.person_id,
      position: { x: mi * 180 + 20, y: gi * 100 + 20 },
      data: { label: `${m.display_name}${m.role ? ` (${m.role})` : ''}` },
      style: {
        background: '#161A2B',
        color: '#EEF0FA',
        border: '1px solid #4F46E5',
        borderRadius: 10,
        fontSize: 12,
        padding: '6px 10px',
      },
    })),
  )

  const edges = members
    .filter((m) => m.parent_person_id)
    .map((m) => ({
      id: `${m.parent_person_id}-${m.person_id}`,
      source: m.parent_person_id!,
      target: m.person_id,
      style: { stroke: '#22D3EE' },
    }))

  return (
    <div className="h-64 w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
      <ReactFlow nodes={nodes} edges={edges} fitView proOptions={{ hideAttribution: true }}>
        <Background color="#27272a" gap={16} />
        <Controls />
      </ReactFlow>
    </div>
  )
}
