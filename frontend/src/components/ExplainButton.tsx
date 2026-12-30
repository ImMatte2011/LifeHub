import NebulaButton from './NebulaButton'

export default function ExplainButton({
  loading = false,
  onClick,
  label = 'Explain',
}: {
  loading?: boolean
  onClick: () => void
  label?: string
}) {
  return (
    <NebulaButton
      type="button"
      data-explain-btn="true"
      busy={loading}
      disabled={loading}
      onClick={onClick}
    >
      {loading ? '…' : label}
    </NebulaButton>
  )
}
