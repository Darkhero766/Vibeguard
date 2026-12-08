const products = [
  { path: '/foxy', name: 'Foxy MCP', detail: 'Recheck an edit in your agent' },
  { path: '/github-protection', name: 'PR Review', detail: 'Inspect changes before merge' },
  { path: '/github-security-scanner', name: 'Repository Scanner', detail: 'Review repository-wide findings' },
];

export function ProductNavigation({ current }: { current: string }) {
  return <nav aria-label="VibeSane products" className="mx-auto grid max-w-6xl gap-px border-y border-border bg-border sm:grid-cols-3">
    {products.map(product => <a key={product.path} href={product.path}
      aria-current={product.path === current ? 'page' : undefined}
      className="vg-focus bg-background px-5 py-4 hover:bg-card aria-[current=page]:border-l-4 aria-[current=page]:border-primary">
      <strong className="block text-sm">{product.name}</strong>
      <span className="mt-1 block text-xs text-muted-foreground">{product.detail}</span>
    </a>)}
  </nav>;
}
