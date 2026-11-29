"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { issuerHref } from "../../labels";
import { TypeForm } from "../../type-form";

export function NewType({ issuer }: { issuer?: string }) {
  const router = useRouter();
  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumbs">
        <Link href="/catalogue">Catalogue</Link>
        {issuer && <Link href={issuerHref(issuer)}>{issuer}</Link>}
      </nav>
      <h1>New Type</h1>
      <p className="hint">Enter a Type by hand, for a coin Numista doesn’t have. Add its Issues once it’s saved.</p>
      <TypeForm
        defaultIssuer={issuer}
        submitLabel="Create Type"
        onSaved={(type) => router.push(`/catalogue/types/${type.id}`)}
        onCancel={() => router.push(issuer ? issuerHref(issuer) : "/catalogue")}
      />
    </>
  );
}
