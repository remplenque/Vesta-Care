import { Guardia } from "@/components/shell/guardia";
import { ShellFamilia } from "@/components/shell/familia";

export default async function Layout({ children, params }: LayoutProps<"/familia/[org]">) {
  const { org } = await params;
  return (
    <Guardia slug={org}>
      <ShellFamilia slug={org}>{children}</ShellFamilia>
    </Guardia>
  );
}
