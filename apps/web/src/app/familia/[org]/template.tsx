/** Cada cambio de sección entra con un deslizamiento corto (460 ms); con reduced-motion aparece sin moverse. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-pagina">{children}</div>;
}
