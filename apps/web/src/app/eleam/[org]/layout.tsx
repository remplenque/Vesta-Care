import { Guardia } from "@/components/shell/guardia";
import { ShellEleam } from "@/components/shell/eleam";

export default async function Layout({ children, params }: LayoutProps<"/eleam/[org]">) {
  const { org } = await params;
  return (
    <Guardia slug={org}>
      <ShellEleam slug={org}>{children}</ShellEleam>
    </Guardia>
  );
}
