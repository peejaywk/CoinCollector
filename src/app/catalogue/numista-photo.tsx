import type { TypeImage } from "@/catalogue/catalogue";

/**
 * A Numista photo, shown straight from Numista and linked to it. It's never downloaded or copied
 * by the app (ADR 0001), so it's a plain <img> rather than next/image, which would fetch and
 * re-serve it through the server.
 */
export function NumistaPhoto({ src, href, alt, size }: { src: string; href: string; alt: string; size: number }) {
  return (
    <a href={href} className="numista-photo" target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element -- linked from Numista, never re-served */}
      <img src={src} alt={alt} width={size} height={size} loading="lazy" referrerPolicy="no-referrer" />
    </a>
  );
}

/** One side's photo with its owner's copyright and licence notice. */
export function NumistaSide({ label, image }: { label: string; image: TypeImage }) {
  return (
    <figure className="numista-side">
      <NumistaPhoto src={image.thumbnailUrl ?? image.url} href={image.url} alt={`${label} (photo on Numista)`} size={140} />
      <figcaption className="hint small">
        {label}
        {image.copyright && (
          <>
            {" · © "}
            {image.copyrightUrl ? <a href={image.copyrightUrl}>{image.copyright}</a> : image.copyright}
          </>
        )}
        {image.licenceName && (
          <>
            {" · "}
            {image.licenceUrl ? <a href={image.licenceUrl}>{image.licenceName}</a> : image.licenceName}
          </>
        )}
      </figcaption>
    </figure>
  );
}
