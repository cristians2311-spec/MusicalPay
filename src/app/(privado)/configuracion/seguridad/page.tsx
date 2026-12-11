import Link from "next/link";
import { PasswordChangePanel } from "@/features/auth/components/password-change-panel";
import { RecoveryCodesPanel } from "@/features/auth/components/recovery-codes-panel";
import { countRecoveryCodes } from "@/features/auth/recovery-codes";
import { findOwnerContext } from "@/lib/auth/owner-context";

export default async function SecurityPage() {
  const { context, error } = await findOwnerContext();
  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><h1>Seguridad</h1><p>Administra la contraseña y el respaldo de acceso a tu cuenta.</p></div>
        <Link className="secondary-button" href="/configuracion">Volver a Configuración</Link>
      </section>
      {context ? (
        <>
          <PasswordChangePanel />
          <RecoveryCodesPanel initialCount={await countRecoveryCodes(context.userId)} />
        </>
      ) : <p role="alert">{error}</p>}
    </div>
  );
}
