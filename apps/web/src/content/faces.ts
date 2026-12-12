// Fictional, AI-generated portraits. No real person appears here (architecture.md, rule 5 and I-11).
// Source and license: see docs/adr/0006-statueto-brand-and-synthetic-landing-faces.md.
// Files in public/faces-pastel/ are the same portraits with the studio backdrop removed and replaced by a
// pastel gradient (design-rules.md 2.2). Originals stay in public/faces/. This is a change to the dataset
// images, which CC BY 4.0 requires us to state (see the footer note).

export interface LandingFace {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  /** Image id in the HelixCipher/Synthetic-Faces-Dataset (CC-BY-4.0). */
  readonly source: string;
}

export const LANDING_FACES: readonly LandingFace[] = [
  { id: "face-01", src: "/faces-pastel/face-01.jpg", alt: "AI-generated portrait of a fictional man in their 40s with curly hair and a slight smile", source: "image_0000007" },
  { id: "face-02", src: "/faces-pastel/face-02.jpg", alt: "AI-generated portrait of a fictional man in their 50s with short hair and a slight smile", source: "image_0000020" },
  { id: "face-03", src: "/faces-pastel/face-03.jpg", alt: "AI-generated portrait of a fictional man in their 40s with short hair and a broad smile", source: "image_0000030" },
  { id: "face-04", src: "/faces-pastel/face-04.jpg", alt: "AI-generated portrait of a fictional man in their 40s with curly hair and a slight smile", source: "image_0000031" },
  { id: "face-05", src: "/faces-pastel/face-05.jpg", alt: "AI-generated portrait of a fictional woman in their 40s with short hair and a slight smile", source: "image_0000091" },
  { id: "face-06", src: "/faces-pastel/face-06.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with curly hair and a calm expression", source: "image_0000109" },
  { id: "face-07", src: "/faces-pastel/face-07.jpg", alt: "AI-generated portrait of a fictional woman in their 50s with short hair and a calm expression", source: "image_0000119" },
  { id: "face-08", src: "/faces-pastel/face-08.jpg", alt: "AI-generated portrait of a fictional woman in their 60s with short hair and a calm expression", source: "image_0000124" },
  { id: "face-09", src: "/faces-pastel/face-09.jpg", alt: "AI-generated portrait of a fictional man in their 60s with short hair and a calm expression", source: "image_0000150" },
  { id: "face-10", src: "/faces-pastel/face-10.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with curly hair and a calm expression", source: "image_0000151" },
  { id: "face-11", src: "/faces-pastel/face-11.jpg", alt: "AI-generated portrait of a fictional woman in their 50s with short hair and a calm expression", source: "image_0000156" },
  { id: "face-12", src: "/faces-pastel/face-12.jpg", alt: "AI-generated portrait of a fictional man in their 30s with curly hair and a broad smile", source: "image_0000162" },
  { id: "face-13", src: "/faces-pastel/face-13.jpg", alt: "AI-generated portrait of a fictional woman in their 50s with curly hair and a broad smile", source: "image_0000195" },
  { id: "face-14", src: "/faces-pastel/face-14.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with a fringe and a calm expression", source: "image_0000198" },
  { id: "face-15", src: "/faces-pastel/face-15.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with curly hair and a broad smile", source: "image_0000207" },
  { id: "face-16", src: "/faces-pastel/face-16.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with curly hair and a calm expression", source: "image_0000227" },
  { id: "face-17", src: "/faces-pastel/face-17.jpg", alt: "AI-generated portrait of a fictional man in their 50s with a fringe and a broad smile", source: "image_0000265" },
  { id: "face-18", src: "/faces-pastel/face-18.jpg", alt: "AI-generated portrait of a fictional woman in their 50s with short hair and a calm expression", source: "image_0000267" },
  { id: "face-19", src: "/faces-pastel/face-19.jpg", alt: "AI-generated portrait of a fictional man in their 50s with short hair and a calm expression", source: "image_0000294" },
  { id: "face-20", src: "/faces-pastel/face-20.jpg", alt: "AI-generated portrait of a fictional man in their 20s with curly hair and a calm expression", source: "image_0000307" },
  { id: "face-21", src: "/faces-pastel/face-21.jpg", alt: "AI-generated portrait of a fictional man in their 50s with curly hair and a broad smile", source: "image_0000328" },
  { id: "face-22", src: "/faces-pastel/face-22.jpg", alt: "AI-generated portrait of a fictional man in their 20s with short hair and a slight smile", source: "image_0000333" },
  { id: "face-23", src: "/faces-pastel/face-23.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with short hair and a calm expression", source: "image_0000339" },
  { id: "face-24", src: "/faces-pastel/face-24.jpg", alt: "AI-generated portrait of a fictional woman in their 50s with a fringe and a broad smile", source: "image_0000353" },
  { id: "face-25", src: "/faces-pastel/face-25.jpg", alt: "AI-generated portrait of a fictional man in their 30s with a fringe and a broad smile", source: "image_0000375" },
  { id: "face-26", src: "/faces-pastel/face-26.jpg", alt: "AI-generated portrait of a fictional woman in their 50s with curly hair and a calm expression", source: "image_0000378" },
  { id: "face-27", src: "/faces-pastel/face-27.jpg", alt: "AI-generated portrait of a fictional woman in their 50s with a fringe and a calm expression", source: "image_0000392" },
  { id: "face-28", src: "/faces-pastel/face-28.jpg", alt: "AI-generated portrait of a fictional woman in their 40s with a fringe and a broad smile", source: "image_0000426" },
  { id: "face-29", src: "/faces-pastel/face-29.jpg", alt: "AI-generated portrait of a fictional man in their 30s with short hair and a calm expression", source: "image_0000469" },
  { id: "face-30", src: "/faces-pastel/face-30.jpg", alt: "AI-generated portrait of a fictional man in their 50s with short hair and a calm expression", source: "image_0000524" },
  { id: "face-31", src: "/faces-pastel/face-31.jpg", alt: "AI-generated portrait of a fictional woman in their 60s with curly hair and a calm expression", source: "image_0000525" },
  { id: "face-32", src: "/faces-pastel/face-32.jpg", alt: "AI-generated portrait of a fictional man in their 40s with a fringe and a slight smile", source: "image_0000533" },
  { id: "face-33", src: "/faces-pastel/face-33.jpg", alt: "AI-generated portrait of a fictional woman in their 30s with short hair and a slight smile", source: "image_0000535" },
  { id: "face-34", src: "/faces-pastel/face-34.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with a fringe and a broad smile", source: "image_0000550" },
  { id: "face-35", src: "/faces-pastel/face-35.jpg", alt: "AI-generated portrait of a fictional woman in their 20s with short hair and a slight smile", source: "image_0000578" },
];
