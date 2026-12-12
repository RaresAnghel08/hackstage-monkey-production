import Image from "next/image";
import { LANDING_FACES, type LandingFace } from "@/content/faces";

const COLUMNS = 5;

/** Deal faces round-robin so every column mixes ages and backgrounds. */
function dealIntoColumns(faces: readonly LandingFace[], count: number): LandingFace[][] {
  const columns: LandingFace[][] = Array.from({ length: count }, () => []);
  faces.forEach((face, index) => columns[index % count]?.push(face));
  return columns;
}

export function FaceCarousel() {
  const columns = dealIntoColumns(LANDING_FACES, COLUMNS);

  return (
    <section className="library" id="library" aria-labelledby="library-title">
      <div className="library-head">
        <h2 id="library-title" className="eyebrow">
          The library
        </h2>
        <p className="library-note">
          Every portrait on this page is AI-generated and fictional.
        </p>
      </div>
      <div className="face-columns">
        {columns.map((faces, columnIndex) => (
          <div className="face-column" data-col={columnIndex + 1} key={columnIndex}>
            <ul className="face-track">
              {/* Two copies make the loop seamless; the second is hidden from assistive tech. */}
              {[0, 1].map((copy) =>
                faces.map((face) => (
                  <li className="face-item" key={`${copy}-${face.id}`} aria-hidden={copy === 1}>
                    <Image
                      className="face"
                      src={face.src}
                      alt={copy === 1 ? "" : face.alt}
                      width={400}
                      height={400}
                      sizes="(max-width: 720px) 30vw, 200px"
                      loading={columnIndex < 3 ? "eager" : "lazy"}
                    />
                  </li>
                )),
              )}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
