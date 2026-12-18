import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { jsPDF as JsPdfClase } from "jspdf";
import { CONTENT_TOP, PAGE_BOTTOM } from "./estilo-informe";
import { pdfTextoOperadores } from "@/test/pdf-text";
import { protegerTextoWinAnsi } from "./texto-winansi";
import { crearLienzo, limpiarNoFinitos, type CabeceraLienzo, type Lienzo } from "./lienzo-informe";

// PNG 1x1 válido (jsPDF necesita decodificarlo para addImage / getImageProperties).
const PNG_1X1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let jsPDF: typeof JsPdfClase;
let autoTable: Parameters<typeof crearLienzo>[1];

beforeAll(async () => {
  jsPDF = (await import("jspdf")).jsPDF;
  autoTable = (await import("jspdf-autotable")).default;
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-15T10:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

const CABECERA: CabeceraLienzo = {
  logoBase64: PNG_1X1,
  textoSuperior: "Control de Calidad — MARCA-X MODELO-Y",
  textoInferior: "CLINICA-SINTETICA",
  codigoInforme: "FT-LEC-6a",
  esFinal: false,
  numeroVersion: 2,
};

const crearDoc = () =>
  protegerTextoWinAnsi(
    new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true })
  );

function nuevo(cabecera: Partial<CabeceraLienzo> = {}): { doc: JsPdfClase; l: Lienzo } {
  const doc = crearDoc();
  return { doc, l: crearLienzo(doc, autoTable, { ...CABECERA, ...cabecera }, crearDoc) };
}

// WinAnsi (CP1252) codifica la raya "—" como \u0097.
const RAYA = "\u0097";

const textoDe = async (blob: Blob) => pdfTextoOperadores(blob);

describe("limpiarNoFinitos", () => {
  it("reemplaza NaN e Infinity (con o sin signo) por una raya", () => {
    expect(limpiarNoFinitos("valor NaN mGy")).toBe("valor — mGy");
    expect(limpiarNoFinitos("Infinity")).toBe("—");
    expect(limpiarNoFinitos("-Infinity y NaN")).toBe("— y —");
  });
  it("no toca palabras que contienen esas letras ni texto normal", () => {
    expect(limpiarNoFinitos("Bananas Infinitesimal 12,5")).toBe("Bananas Infinitesimal 12,5");
  });
});

describe("crearLienzo — paginación", () => {
  it("nuevaPagina agrega una página, reinicia y y dibuja el encabezado", async () => {
    const { doc, l } = nuevo();
    expect(doc.getNumberOfPages()).toBe(1);
    l.y = 200;
    l.nuevaPagina();
    expect(doc.getNumberOfPages()).toBe(2);
    expect(l.y).toBe(CONTENT_TOP);
    expect(l.enTopeDePagina()).toBe(true);
    const texto = await textoDe(l.finalizar());
    expect(texto).toContain("CLINICA-SINTETICA");
    expect(texto).toContain("MARCA-X MODELO-Y");
  });

  it("checkPage solo salta de página cuando el contenido no cabe", () => {
    const { doc, l } = nuevo();
    l.y = CONTENT_TOP;
    l.checkPage(10);
    expect(doc.getNumberOfPages()).toBe(1);
    l.y = PAGE_BOTTOM - 5;
    l.checkPage(10);
    expect(doc.getNumberOfPages()).toBe(2);
    expect(l.y).toBe(CONTENT_TOP);
  });

  it("addParagraph avanza y; un párrafo largo parte la página", () => {
    const { doc, l } = nuevo();
    l.y = CONTENT_TOP;
    l.addParagraph("Texto corto de prueba.");
    expect(l.y).toBeGreaterThan(CONTENT_TOP);
    expect(doc.getNumberOfPages()).toBe(1);
    for (let i = 0; i < 40; i++) l.addParagraph("palabra ".repeat(60).trim());
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  });

  it("altoParrafo coincide con lo que consume addParagraph", () => {
    const { l } = nuevo();
    const texto = "palabra ".repeat(80).trim();
    l.y = CONTENT_TOP;
    const alto = l.altoParrafo(texto);
    l.addParagraph(texto);
    expect(l.y - CONTENT_TOP).toBeCloseTo(alto, 6);
  });

  it("una línea sin espacios más ancha que la caja se reduce sin salirse", async () => {
    const { l } = nuevo();
    l.y = CONTENT_TOP;
    l.addParagraph("X".repeat(200));
    expect(l.y).toBeGreaterThan(CONTENT_TOP);
    expect(await textoDe(l.finalizar())).toContain("XXXX");
  });
});

describe("crearLienzo — elementos", () => {
  it("addSectionTitle dibuja el título, la regla y deja y debajo", async () => {
    const { l } = nuevo();
    l.y = CONTENT_TOP;
    l.addSectionTitle("INTRODUCCIÓN");
    expect(l.y).toBeGreaterThan(CONTENT_TOP);
    expect(await textoDe(l.finalizar())).toContain("INTRODUCCI");
  });

  it("addSubsectionTitle antepone el número y evita títulos huérfanos al pie", () => {
    const { doc, l } = nuevo();
    l.y = PAGE_BOTTOM - 8;
    l.addSubsectionTitle("3.A.1.1.", "Objetivo");
    expect(doc.getNumberOfPages()).toBe(2);
  });

  it("addSubsectionParagraph reserva título y párrafo como un solo bloque", () => {
    const { doc, l } = nuevo();
    l.y = PAGE_BOTTOM - 20;
    l.addSubsectionParagraph("3.A.1.2.", "Instrumentación", "palabra ".repeat(200).trim());
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });

  it("renderNoAplicaCompacto imprime cada título con 'No aplica.'", async () => {
    const { l } = nuevo();
    l.y = CONTENT_TOP;
    l.renderNoAplicaCompacto(["Objetivo", "Metodología", "Resultados"]);
    expect(l.y).toBeGreaterThan(CONTENT_TOP);
    const texto = await textoDe(l.finalizar());
    expect(texto.match(/No aplica\./g)?.length).toBe(3);
  });

  it("dibujarVeredicto imprime la etiqueta y avanza y", async () => {
    const { l } = nuevo();
    l.y = CONTENT_TOP;
    l.dibujarVeredicto("NO FAVORABLE");
    expect(l.y - CONTENT_TOP).toBeCloseTo(l.ALTO_VEREDICTO, 6);
    expect(await textoDe(l.finalizar())).toContain("NO FAVORABLE");
  });

  it("drawImagenCard devuelve true con imagen válida y false (sin romper) con una inválida", () => {
    const { l } = nuevo();
    l.y = CONTENT_TOP;
    expect(l.drawImagenCard("Plano radiométrico", PNG_1X1)).toBe(true);
    const yTrasOk = l.y;
    expect(yTrasOk).toBeGreaterThan(CONTENT_TOP);
    expect(l.drawImagenCard("Rota", "no-es-una-imagen")).toBe(false);
    expect(l.y).toBeGreaterThan(yTrasOk);
  });

  it("medirAltoTabla mide sin dibujar en el documento", () => {
    const { doc, l } = nuevo();
    const alto = l.medirAltoTabla({
      body: [
        ["a", "b"],
        ["c", "d"],
      ],
    });
    expect(alto).toBeGreaterThan(0);
    expect(doc.getNumberOfPages()).toBe(1);
    expect(l.y).toBe(CONTENT_TOP);
  });

  it("NaN e Infinity se imprimen como raya en párrafos y títulos", async () => {
    const { l } = nuevo();
    l.y = CONTENT_TOP;
    l.addParagraph("El kerma fue NaN y la razón Infinity.");
    l.addSubsectionTitle("3.A.7.", "Valor NaN");
    const texto = await textoDe(l.finalizar());
    expect(texto).not.toMatch(/NaN|Infinity/);
    expect(texto).toContain(RAYA);
  });
});

describe("crearLienzo — TOC, marca de agua y numeración", () => {
  it("inserta CONTENIDO tras la portada con las entradas y las páginas corregidas", async () => {
    const { doc, l } = nuevo();
    l.nuevaPagina();
    l.addSectionTitle("INFORMACIÓN DE LA PRÁCTICA");
    l.registrarToc("INFORMACIÓN DE LA PRÁCTICA");
    l.nuevaPagina();
    l.addSectionTitle("INTRODUCCIÓN");
    l.registrarToc("INTRODUCCIÓN");
    l.registrarToc("3.A.1. Subtítulo", 2);
    const blob = l.finalizar();
    // portada + 2 de contenido + 1 TOC (una página) = 4
    expect(doc.getNumberOfPages()).toBe(4);
    const texto = await textoDe(blob);
    expect(texto).toContain("CONTENIDO");
    expect(texto).toContain("(3) Tj"); // INFORMACIÓN en la página 3 tras insertar el TOC
    expect(texto).toContain("(4) Tj");
  });

  it("el TOC largo se reparte en varias páginas y se repite el título", async () => {
    const { doc, l } = nuevo();
    l.nuevaPagina();
    for (let i = 0; i < 60; i++) l.registrarToc(`Sección número ${i}`);
    const blob = l.finalizar();
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(4);
    const texto = await textoDe(blob);
    expect(texto.match(/\(CONTENIDO\) Tj/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("la marca PRE-INFORME aparece solo en borrador", async () => {
    const borrador = nuevo({ esFinal: false });
    borrador.l.nuevaPagina();
    expect(await textoDe(borrador.l.finalizar())).toContain("(PRE-INFORME) Tj");

    const oficial = nuevo({ esFinal: true });
    oficial.l.nuevaPagina();
    const texto = await textoDe(oficial.l.finalizar());
    expect(texto).not.toContain("(PRE-INFORME) Tj");
    expect(texto).not.toContain("PRE-INFORME");
  });

  it("la versión oficial estampa la marca de agua de imagen si se provee", () => {
    const { doc, l } = nuevo({ esFinal: true, marcaAguaBase64: PNG_1X1 });
    const addImage = vi.spyOn(doc, "addImage");
    l.nuevaPagina();
    l.finalizar();
    const conMarca = addImage.mock.calls.filter((c) => (c as unknown[])[0] === PNG_1X1);
    // logo (portada no lleva) + header de la pág. 2 + marca en 2 páginas
    expect(conMarca.length).toBeGreaterThanOrEqual(3);
  });

  it("numera 'Página n de N' con el código, la versión y la fecha de generación", async () => {
    const { l } = nuevo();
    l.nuevaPagina();
    l.nuevaPagina();
    const texto = await textoDe(l.finalizar());
    expect(texto).toContain("(Página 1 de 3) Tj");
    expect(texto).toContain("(Página 3 de 3) Tj");
    expect(texto).toContain("FT-LEC-6a | Versión 2 \\(PRE-INFORME\\) | Generado: ");
    expect(texto).toContain("www.sievert.com.co");
  });

  it("versión oficial sin número muestra OFICIAL", async () => {
    const { l } = nuevo({ esFinal: true, numeroVersion: undefined });
    expect(await textoDe(l.finalizar())).toContain("FT-LEC-6a | OFICIAL | Generado: ");
  });

  it("borrador sin número de versión muestra PRE-INFORME en el pie", async () => {
    const { l } = nuevo({ esFinal: false, numeroVersion: undefined });
    expect(await textoDe(l.finalizar())).toContain("FT-LEC-6a | PRE-INFORME | Generado: ");
  });
});
