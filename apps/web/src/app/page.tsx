import { Suspense } from "react";
import { Entrada } from "./entrada";

export default function Page() {
  return (
    <Suspense>
      <Entrada />
    </Suspense>
  );
}
