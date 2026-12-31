"use client";
import { Eye, EyeOff } from "lucide-react";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useSesion } from "@/lib/sesion";
import type { Yo } from "@/lib/tipos";
import { Button } from "@/components/ui/button";
import { Campo, Input } from "@/components/ui/campo";

/** Entrar con correo y contraseña. Los errores se dicen junto al campo y el foco vuelve a donde hay que corregir. */
export function FormularioAcceso({ alEntrar }: { alEntrar: (yo: Yo) => void }) {
  const entrar = useSesion((s) => s.entrar);
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [ver, setVer] = useState(false);
  const [mayusculas, setMayusculas] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<{ email?: string; clave?: string }>({});
  const refEmail = useRef<HTMLInputElement>(null);
  const refClave = useRef<HTMLInputElement>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError({ email: "Escribe tu correo completo, como nombre@correo.cl." });
      refEmail.current?.focus();
      return;
    }
    if (!clave) {
      setError({ clave: "Escribe tu contraseña." });
      refClave.current?.focus();
      return;
    }
    setError({});
    setOcupado(true);
    try {
      alEntrar(await entrar(email.trim(), clave));
    } catch (x) {
      setError({ clave: (x as Error).message });
      setOcupado(false);
      refClave.current?.focus();
      refClave.current?.select();
    }
  };
  const tecla = (e: KeyboardEvent) => setMayusculas(e.getModifierState("CapsLock"));

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      <Campo etiqueta="Correo" error={error.email}>
        {(p) => (
          <Input
            {...p}
            ref={refEmail}
            type="email"
            name="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Campo>
      <Campo etiqueta="Contraseña" error={error.clave} ayuda={mayusculas ? "Tienes activadas las mayúsculas." : undefined}>
        {(p) => (
          <div className="relative">
            <Input
              {...p}
              ref={refClave}
              type={ver ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              maxLength={200}
              className="pr-12"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              onKeyUp={tecla}
              onBlur={() => setMayusculas(false)}
            />
            <button
              type="button"
              onClick={() => setVer((v) => !v)}
              aria-label={ver ? "Ocultar la contraseña" : "Mostrar la contraseña"}
              className="absolute right-0 top-0 grid size-11 place-items-center rounded-md text-muted hover:text-text focus-visible:shadow-focus focus-visible:outline-none"
            >
              {ver ? <EyeOff aria-hidden className="size-5 stroke-[1.75]" /> : <Eye aria-hidden className="size-5 stroke-[1.75]" />}
            </button>
          </div>
        )}
      </Campo>
      <Button type="submit" size="lg" loading={ocupado}>
        Entrar
      </Button>
      <p className="text-small text-muted">¿Olvidaste tu contraseña o no tienes cuenta? Pídesela a la dirección de la residencia o a quien te invitó.</p>
    </form>
  );
}
