import { describe, it, expect, vi, beforeEach } from "vitest";

// getLogoBase64 hace fetch("/logo-informe-v2.png") — se mockea con un PNG mínimo.
function okPngFetch() {
  return vi.fn().mockResolvedValue({
    ok: true,
    blob: async () =>
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" }),
  });
}
vi.stubGlobal("fetch", okPngFetch());

import { db } from "@/lib/db";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { latin1, pdfText, pdfTextoCorrido } from "@/test/pdf-text";
import { MOTIVOS_NO_EJECUTADA } from "@/lib/equipos/no-ejecutada";
import type { ConvInformeSeccion } from "@/lib/equipos/convencional/db/types";
import {
  generarPreInforme,
  getLogoBase64,
  getMarcaAguaBase64,
  resetLogoCache,
  resetMarcaAguaCache,
  resolverAccionesTexto,
  subseccionesNoAplica,
  textoCampo,
  textoFecha,
} from "./generar-pre-informe";
import {
  CONTENT_TOP,
  CONTENT_WIDTH,
  FONT,
  LINE_H,
  MARGIN_BOTTOM,
  MARGIN_LEFT,
  MARGIN_RIGHT,
  MARGIN_TOP,
  PAGE_BOTTOM,
  SPACE,
  TABLE_STYLE,
} from "./estilo-informe";

// PNG 1x1 válido → doc.getImageProperties devuelve dimensiones reales y
// doc.addImage no lanza (ejercita el camino de tarjeta con foto).
function tinyPngBlob(): Blob {
  const bytes = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    ),
    (c) => c.charCodeAt(0)
  );
  return new Blob([bytes], { type: "image/png" });
}

beforeEach(async () => {
  await resetTestDb();
  resetLogoCache();
  resetMarcaAguaCache();
  vi.stubGlobal("fetch", okPngFetch());
});

/** Texto de la firma "Responsable de visita" (hasta la firma siguiente). */
function firmaResponsableVisita(text: string): string {
  const i = text.indexOf("Responsable de visita:");
  const j = text.indexOf("Responsable de generaci", i);
  return i < 0 ? "" : text.slice(i, j < 0 ? undefined : j);
}

/** Texto desde la firma "Responsable de generación de documento". */
function firmaResponsableGeneracion(text: string): string {
  const i = text.indexOf("Responsable de generaci");
  return i < 0 ? "" : text.slice(i);
}

describe("generarPreInforme — contrato de datos", () => {
  it("visita inexistente → null", async () => {
    expect(await generarPreInforme("no-existe")).toBeNull();
  });

  it("#123: el PDF se genera comprimido (FlateDecode) — los PNG no quedan como píxeles crudos", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const blob = await generarPreInforme(visita!.id!);
    const crudo = latin1(new Uint8Array(await blob!.arrayBuffer()));
    expect(crudo).toContain("/FlateDecode");
  });

  it("genera un Blob application/pdf para una visita CONVENCIONAL", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const blob = await generarPreInforme(visita!.id!);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob!.type).toBe("application/pdf");
    expect(blob!.size).toBeGreaterThan(1000);
  });

  it("el nombre del cliente, la sede y la serie del equipo llegan al PDF", async () => {
    const { visita, cliente, sede, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.clientes.update(cliente.id!, { nombre_cliente: "CLINICA-MARCADOR-CLI" });
    await db.sedes.update(sede.id!, { nombre_sede: "SEDE-MARCADOR" });
    await db.equipos.update(equipo.id!, { gen_numero_serie: "SERIE-MARCADOR-999" });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("CLINICA-MARCADOR-CLI");
    expect(text).toContain("SERIE-MARCADOR-999");
  });

  it("un CONVENCIONAL portátil se identifica como RAYOS X PORTÁTIL", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipos.update(equipo.id!, { tipo_instalacion: "portatil" });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("(RAYOS X PORTÁTIL) Tj");
    expect(text).not.toContain("(CONVENCIONAL) Tj");
  });

  it("un CONVENCIONAL fijo se sigue identificando como CONVENCIONAL", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipos.update(equipo.id!, { tipo_instalacion: "fijo" });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("(CONVENCIONAL) Tj");
    expect(text).not.toContain("RAYOS X PORTÁTIL");
  });

  it("texto con caracteres fuera de WinAnsi (≤, espacio fino) no rompe la codificación del PDF", async () => {
    const { visita, cliente } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.clientes.update(cliente.id!, { nombre_cliente: "CLINICA ≤ MARCADOR" });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("CLINICA <= MARCADOR");
    // Una cadena con un solo carácter no-WinAnsi se codifica entera a 2 bytes
    // (byte nulo por letra → texto espaciado). Ningún Tj debe llevar nulos.
    const tjs = text.split("\n").filter((l) => l.endsWith("Tj"));
    expect(tjs.length).toBeGreaterThan(0);
    expect(tjs.filter((l) => l.includes("\u0000"))).toEqual([]);
  });

  it("#68: los decimales del informe usan coma (es-CO), no punto", async () => {
    const { visita, ubicacion } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.ubicaciones_rx.update(ubicacion.id!, {
      ancho_m: 2.5,
      largo_m: 3.2,
      alto_m: 2.8,
      area_m2: 8,
    });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    // La tabla "Dimensiones de la sala" imprime 2,5 m / 3,2 m / 2,8 m con
    // coma decimal. (No se afirma la ausencia de "2.5" porque el PDF crudo
    // lleva números con punto en sus estructuras internas.)
    expect(text).toContain("2,5");
    expect(text).toContain("3,2");
    expect(text).toContain("2,8");
  });

  it("equipo sin paquete (no-CONVENCIONAL) también genera el PDF (ruta legacy)", async () => {
    const { visita, equipo } = await seedGraph();
    await db.equipos.update(equipo.id!, { tipo_equipo: "CT" });
    const blob = await generarPreInforme(visita!.id!);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob!.type).toBe("application/pdf");
  });

  it("#61: características del equipo y energía de fotones/electrones llegan al informe", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipos.update(equipo.id!, {
      gen_marca: "EQ-MARCA-61",
      gen_numero_serie: "EQ-SERIE-61",
      gen_energia_fotones_mev: "ENERGIA-MARCADOR-61",
    });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("EQ-MARCA-61");
    expect(text).toContain("EQ-SERIE-61");
    expect(text).toContain("ENERGIA-MARCADOR-61");
  });

  it("#61 (D2b): el informe renderiza todos los tubos del equipo, numerados si hay más de uno", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL", conTubo: false });
    await db.tubos.bulkAdd([
      { id: randomUUID(), equipo_id: equipo.id!, marca: "TUBO-UNO-MARCA" },
      { id: randomUUID(), equipo_id: equipo.id!, marca: "TUBO-DOS-MARCA" },
    ]);
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("Especificaciones del Tubo 1");
    expect(text).toContain("Especificaciones del Tubo 2");
    expect(text).toContain("TUBO-UNO-MARCA");
    expect(text).toContain("TUBO-DOS-MARCA");
  });

  it("el informe ya no imprime la leyenda de cantidad de tubos", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL", conTubo: false });
    await db.tubos.bulkAdd([
      { id: randomUUID(), equipo_id: equipo.id! },
      { id: randomUUID(), equipo_id: equipo.id! },
    ]);
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).not.toContain("El equipo cuenta con");
    expect(text).not.toContain("no tiene tubos registrados");
  });

  it("#61 (D2b): un tubo soft-borrado no sale en el informe", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL", conTubo: false });
    await db.tubos.bulkAdd([
      { id: randomUUID(), equipo_id: equipo.id!, marca: "TUBO-VIVO" },
      {
        id: randomUUID(),
        equipo_id: equipo.id!,
        marca: "TUBO-BORRADO",
        deleted_at: new Date().toISOString(),
      },
    ]);
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("TUBO-VIVO");
    expect(text).not.toContain("TUBO-BORRADO");
  });

  it("#61: 'Otras identificaciones' salen en el informe; una borrada no", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipo_identificaciones.bulkAdd([
      {
        id: randomUUID(),
        equipo_id: equipo.id!,
        subtabla: "otra",
        nombre: "IDEN-PLACA",
        orden: 1,
      },
      {
        id: randomUUID(),
        equipo_id: equipo.id!,
        subtabla: "otra",
        nombre: "IDEN-INVENTARIO",
        orden: 2,
      },
      {
        id: randomUUID(),
        equipo_id: equipo.id!,
        subtabla: "otra",
        nombre: "IDEN-BORRADA",
        orden: 3,
        deleted_at: new Date().toISOString(),
      },
    ]);
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("Otras identificaciones del equipo de rayos X");
    expect(text).toContain("IDEN-PLACA");
    expect(text).toContain("IDEN-INVENTARIO");
    expect(text).not.toContain("IDEN-BORRADA");
  });

  it("#61: las identificaciones de subtabla generador/tubo/colimador NO van a la lista 'Otras'", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipo_identificaciones.bulkAdd([
      { id: randomUUID(), equipo_id: equipo.id!, subtabla: "generador", nombre: "REF-GENERADOR" },
      { id: randomUUID(), equipo_id: equipo.id!, subtabla: "otra", nombre: "IDEN-SUELTA" },
    ]);
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("IDEN-SUELTA");
    expect(text).not.toContain("REF-GENERADOR");
  });

  // Nota: el render de la imagen en sí (tarjeta foto/tabla, drawImagenCard) no se
  // puede ejercitar bajo happy-dom + fake-indexeddb — el Blob no sobrevive el
  // round-trip por IndexedDB (vuelve como objeto plano y FileReader lo rechaza),
  // así que `dataUrl` queda undefined y se toma la rama sin foto. Estos tests
  // cubren la carga de identificaciones, el ref_id por tubo y que la presencia de
  // filas con blob no rompe la generación (rama `.catch` de blobADataUrl).
  it("#61: una identificación de generador con blob no rompe el informe", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipos.update(equipo.id!, { gen_marca: "MARCA-CARD-61" });
    await db.equipo_identificaciones.add({
      id: randomUUID(),
      equipo_id: equipo.id!,
      subtabla: "generador",
      blob_local: tinyPngBlob(),
    });
    const blob = await generarPreInforme(visita!.id!);
    expect(blob).not.toBeNull();
    const text = await pdfText(blob!);
    expect(text).toContain("Características del Generador");
    expect(text).toContain("MARCA-CARD-61");
  });

  it("#61: identificaciones de tubo (ref_id) y colimador se cargan sin romper el informe", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL", conTubo: false });
    const tuboA = randomUUID();
    const tuboB = randomUUID();
    await db.tubos.bulkAdd([
      { id: tuboA, equipo_id: equipo.id!, marca: "TUBO-A-CARD" },
      { id: tuboB, equipo_id: equipo.id!, marca: "TUBO-B-CARD" },
    ]);
    await db.equipo_identificaciones.bulkAdd([
      {
        id: randomUUID(),
        equipo_id: equipo.id!,
        subtabla: "tubo",
        ref_id: tuboB,
        blob_local: tinyPngBlob(),
      },
      {
        id: randomUUID(),
        equipo_id: equipo.id!,
        subtabla: "colimador",
        blob_local: tinyPngBlob(),
      },
    ]);
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("Especificaciones del Tubo 2");
    expect(text).toContain("TUBO-B-CARD");
    expect(text).toContain("Características del Colimador");
  });

  it("#63: piso y techo del blindaje salen en la tabla de áreas colindantes", async () => {
    const { visita, ubicacion } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.ubicaciones_rx.update(ubicacion.id!, {
      piso_desc: "PISO-MARCADOR-63",
      techo_desc: "TECHO-MARCADOR-63",
    });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("PISO-MARCADOR-63");
    expect(text).toContain("TECHO-MARCADOR-63");
  });

  it("#52: si falla la carga del logo, el PDF se genera igual (fallback de texto)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    resetLogoCache();
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const blob = await generarPreInforme(visita!.id!);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob!.type).toBe("application/pdf");
  });

  it("#52: getLogoBase64 resuelve a '' cuando el asset responde 404, sin lanzar", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    resetLogoCache();
    await expect(getLogoBase64()).resolves.toBe("");
  });

  it("getMarcaAguaBase64 resuelve a data URL cuando el asset existe", async () => {
    resetMarcaAguaCache();
    await expect(getMarcaAguaBase64()).resolves.toMatch(/^data:/);
  });

  it("getMarcaAguaBase64 resuelve a '' cuando el asset responde 404, sin lanzar", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    resetMarcaAguaCache();
    await expect(getMarcaAguaBase64()).resolves.toBe("");
  });

  it("visita NO final: NO pide la marca de agua oficial (queda 'PRE-INFORME') ni el banner de cierre (#198)", async () => {
    resetMarcaAguaCache();
    const fetchMock = okPngFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const blob = await generarPreInforme(visita!.id!);
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    // La última página lleva solo el pie estándar, no un segundo pie (#198).
    expect(urls).not.toContain("/pie-pagina-sievert.png");
    expect(urls).not.toContain("/marca-agua-sievert.png");
    expect(await pdfText(blob!)).toContain("PRE-INFORME");
  });

  it("visita FINAL (flujo sin paquete dedicado, sin pruebas pendientes): pide la marca de agua oficial y ya no lleva 'PRE-INFORME'", async () => {
    resetMarcaAguaCache();
    const fetchMock = okPngFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { visita } = await seedGraph({ tipoEquipo: "CT", estadoVisita: "aprobada" });
    const blob = await generarPreInforme(visita!.id!);
    expect(blob).toBeInstanceOf(Blob);
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls).toContain("/marca-agua-sievert.png");
    expect(await pdfText(blob!)).not.toContain("PRE-INFORME");
  });

  it("#60: la fecha de expiración de la licencia sale dd/mm/aaaa en el informe", async () => {
    const { visita, ubicacion } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.ubicaciones_rx.update(ubicacion.id!, {
      fecha_expiracion_licencia: "2027-03-15",
    });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("15/03/2027");
  });

  it("#108: 'Responsable de visita' toma el contacto del cliente, no el técnico de Sievert", async () => {
    const { visita, cliente } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const tecnicoId = randomUUID();
    await db.usuarios.add({
      id: tecnicoId,
      nombre: "TECNICO-SIEVERT-NO-DEBE-SALIR",
      cedula: "999999",
      cargo: "tecnico",
      activo: true,
    });
    await db.visitas.update(visita!.id!, { tecnico_id: tecnicoId });

    await db.contactos.add({
      id: randomUUID(),
      cliente_id: cliente.id!,
      nombre: "RESPONSABLE-VISITA-CLIENTE",
      cargo: "responsable_visita",
      cedula: "111222",
      para_programar: false,
    });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("RESPONSABLE-VISITA-CLIENTE");
    expect(text).toContain("111222");
    // #266: el técnico sí firma, pero como responsable de generación, nunca
    // en la firma de "Responsable de visita".
    expect(firmaResponsableVisita(text)).not.toContain("TECNICO-SIEVERT-NO-DEBE-SALIR");
  });

  it("#108: sin contacto responsable_visita → muestra '—' en vez del técnico", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const tecnicoId = randomUUID();
    await db.usuarios.add({
      id: tecnicoId,
      nombre: "TECNICO-SIEVERT-SIN-CONTACTO",
      cedula: "888888",
      cargo: "tecnico",
      activo: true,
    });
    await db.visitas.update(visita!.id!, { tecnico_id: tecnicoId });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(firmaResponsableVisita(text)).not.toContain("TECNICO-SIEVERT-SIN-CONTACTO");
  });

  it("#266: 'Responsable de generación' es el técnico asignado, no quien genera el informe", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const tecnicoId = randomUUID();
    const aprobadorId = randomUUID();
    await db.usuarios.bulkAdd([
      {
        id: tecnicoId,
        nombre: "TECNICO-ASIGNADO-FIRMA",
        cedula: "100",
        cargo: "tecnico",
        activo: true,
      },
      {
        id: aprobadorId,
        nombre: "APROBADOR-NO-FIRMA",
        cedula: "200",
        cargo: "coordinador",
        activo: true,
      },
    ]);
    await db.visitas.update(visita!.id!, { tecnico_id: tecnicoId });

    const text = await pdfText(
      (await generarPreInforme(visita!.id!, { usuarioGeneradorId: aprobadorId }))!
    );
    expect(firmaResponsableGeneracion(text)).toContain("TECNICO-ASIGNADO-FIRMA");
    expect(text).not.toContain("APROBADOR-NO-FIRMA");
  });

  it("#109: 'Responsable de generación de documento' toma nombre y cargo del usuario que genera el informe", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const generadorId = randomUUID();
    await db.usuarios.add({
      id: generadorId,
      nombre: "COORDINADOR-GENERADOR-INFORME",
      cedula: "555444",
      cargo: "coordinador",
      activo: true,
    });

    const text = await pdfText(
      (await generarPreInforme(visita!.id!, { usuarioGeneradorId: generadorId }))!
    );
    expect(text).toContain("COORDINADOR-GENERADOR-INFORME");
    expect(text).toContain("Responsable de generaci");
  });

  it("#109: sin usuarioGeneradorId → la fila queda en blanco, el PDF no se rompe", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const blob = await generarPreInforme(visita!.id!);
    expect(blob).toBeInstanceOf(Blob);
    const text = await pdfText(blob!);
    expect(text).toContain("Responsable de generaci");
  });

  it("#109: con titulo_firma → usa el título libre en vez del rol genérico", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const generadorId = randomUUID();
    await db.usuarios.add({
      id: generadorId,
      nombre: "NINI-GOMEZ",
      cedula: "555444",
      cargo: "coordinador",
      titulo_firma: "Coordinadora de estudios y controles",
      activo: true,
    });

    const text = await pdfText(
      (await generarPreInforme(visita!.id!, { usuarioGeneradorId: generadorId }))!
    );
    expect(text).toContain("Coordinadora de estudios y controles");
  });

  it("#109: sin titulo_firma → cae a ROL_LABELS[cargo]", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const generadorId = randomUUID();
    await db.usuarios.add({
      id: generadorId,
      nombre: "SIN-TITULO-LIBRE",
      cedula: "555555",
      cargo: "coordinador",
      activo: true,
    });

    const text = await pdfText(
      (await generarPreInforme(visita!.id!, { usuarioGeneradorId: generadorId }))!
    );
    expect(text).toContain("Coordinador");
  });

  it("#195: 'Responsable Sievert S.A.S.' toma nombre y título del Director Técnico configurado", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.configuracion_informe.put({
      id: "global",
      director_nombre: "DIRECTORA-TECNICA-MARCADOR",
      director_titulo: "Fisica Medica Licencia 1234",
    });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("Responsable Sievert S.A.S");
    expect(text).toContain("DIRECTORA-TECNICA-MARCADOR");
    expect(text).toContain("Fisica Medica Licencia 1234");
  });

  it("firma del director: nombre, cédula, cargo y por último la licencia", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.configuracion_informe.put({
      id: "global",
      director_nombre: "NOMBRE-DIRECTOR",
      director_cedula: "987654321",
      director_titulo: "CARGO-DIRECTOR",
      director_licencia: "LICENCIA-DIRECTOR-0001",
    });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    const iNombre = text.indexOf("NOMBRE-DIRECTOR");
    const iCedula = text.indexOf("C.C. 987654321");
    const iCargo = text.indexOf("CARGO-DIRECTOR");
    const iLicencia = text.indexOf("LICENCIA-DIRECTOR-0001");
    expect(iNombre).toBeGreaterThan(-1);
    expect(iCedula).toBeGreaterThan(iNombre);
    expect(iCargo).toBeGreaterThan(iCedula);
    expect(iLicencia).toBeGreaterThan(iCargo);
  });

  it("firma del director: sin licencia configurada no imprime un renglón vacío ni rompe el PDF", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.configuracion_informe.put({
      id: "global",
      director_nombre: "DIRECTOR-SIN-LICENCIA",
      director_titulo: "CARGO-SIN-LICENCIA",
    });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("CARGO-SIN-LICENCIA");
  });

  it("#195: sin título configurado → cae a 'Director Técnico' bajo el nombre", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.configuracion_informe.put({ id: "global", director_nombre: "DIRECTOR-SIN-TITULO" });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("DIRECTOR-SIN-TITULO");
    expect(text).not.toContain("Sievert Protecci");
    expect(text).toContain("Director T");
  });

  it("#195: sin configuración → el renglón genérico de siempre, el PDF no se rompe", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("Director T");
    expect(text).toContain("Sievert Protecci");
  });

  it("#195: la firma configurada se dibuja como imagen", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.configuracion_informe.put({ id: "global", director_nombre: "DIRECTOR-CON-FIRMA" });
    const contarImagenes = (t: string) => (t.match(/\/Subtype \/Image/g) ?? []).length;

    const sinFirma = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(sinFirma).toContain("DIRECTOR-CON-FIRMA");

    // `director_firma_url` como URL completa: descargarEvidencia la baja con fetch.
    await db.configuracion_informe.update("global", {
      director_firma_url: "https://firmas.test/director.png",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "https://firmas.test/director.png"
          ? { ok: true, blob: async () => tinyPngBlob() }
          : {
              ok: true,
              blob: async () =>
                new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
                  type: "image/png",
                }),
            }
      )
    );
    resetLogoCache();
    const conFirma = await pdfText((await generarPreInforme(visita!.id!))!);
    // (> y no +1: un PNG con alfa agrega además su máscara /SMask como imagen)
    expect(contarImagenes(conFirma)).toBeGreaterThan(contarImagenes(sinFirma));
  });

  it("#195: una firma configurada pero inservible no rompe el PDF", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.configuracion_informe.put({
      id: "global",
      director_nombre: "DIRECTOR-FIRMA-ROTA",
      director_firma_url: "https://firmas.test/no-existe.png",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, blob: async () => new Blob() }))
    );
    resetLogoCache();
    const blob = await generarPreInforme(visita!.id!);
    expect(blob).toBeInstanceOf(Blob);
    expect(await pdfText(blob!)).toContain("DIRECTOR-FIRMA-ROTA");
  });

  it("versión oficial: acepta un qrDataUrl sin romper", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita: "aprobada" });
    // Un informe OFICIAL no se emite con pruebas PENDIENTE: se excluyen todas
    // las secciones (No aplica) para que el concepto general sea concluyente.
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: false,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    const qr =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const blob = await generarPreInforme(visita!.id!, { qrDataUrl: qr });
    expect(blob).toBeInstanceOf(Blob);
  });

  it("versión oficial con pruebas pendientes → null (no se emite)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita: "aprobada" });
    // Secciones incluidas pero sin datos → PENDIENTE → el OFICIAL no se genera.
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: true,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    expect(await generarPreInforme(visita!.id!)).toBeNull();
  });
});

describe("concepto general y acciones correctivas", () => {
  it("borrador con pruebas sin datos → CONCEPTO PENDIENTE + nota explicativa", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita: "en_progreso" });
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: true,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    // Sin datos en ninguna prueba: nada Conforme ni No conforme → el concepto
    // general (y todas las filas del resumen) quedan en PENDIENTE.
    expect(text).toContain("PENDIENTE");
    expect(text).not.toContain("FAVORABLE");
  });

  it("ya no existe la sección consolidada 'ACCIONES CORRECTIVAS'", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).not.toContain("ACCIONES CORRECTIVAS");
  });

  it("la numeración de subsecciones de la 2.8 no salta la .5 cuando no hay datos", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita: "en_progreso" });
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: true,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    // Antes: 2.8.4 → 2.8.6 (se quemaba la .5). Ahora la .5 existe.
    expect(text).toContain("2.8.4.");
    expect(text).toContain("2.8.5.");
  });

  it("la evidencia de la 2.2 se rotula 'Evidencia gráfica', no 'Fotografías'", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita: "en_progreso" });
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: true,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("Evidencia gr");
    expect(text).not.toContain("Fotograf");
  });

  it("el texto de acciones correctivas guardado por el usuario se imprime en el PDF para cualquier prueba (no solo 2.1/2.2/2.13)", async () => {
    // 2.3 (colimación) con valores que evalúan Conforme: sin desviación entre
    // nominal/medido y esfera de perpendicularidad en el centro.
    const { visita } = await seedGraph({
      tipoEquipo: "CONVENCIONAL",
      estadoVisita: "en_progreso",
    });
    await db.conv_colimacion.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      anodo_nominal: 10,
      anodo_medido: 10,
      catodo_nominal: 10,
      catodo_medido: 10,
      izquierda_nominal: 10,
      izquierda_medido: 10,
      derecha_nominal: 10,
      derecha_medido: 10,
      posicion_esfera: "Centro",
    });
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: true,
        acciones_correctivas: i + 1 === 3 ? "OBSERVACION-PUNTUAL-MARCADOR-2-3" : undefined,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("OBSERVACION-PUNTUAL-MARCADOR-2-3");
    expect(text).not.toContain(
      "Se recomienda mantener las condiciones actuales de operación del equipo y continuar con el seguimiento periódico dentro del programa de control de calidad."
    );
  });
});

describe("#60 — formateo de campos de licencia", () => {
  it("textoCampo: null / undefined / '' / solo espacios → 'No reporta' por defecto", () => {
    expect(textoCampo(null)).toBe("No reporta");
    expect(textoCampo(undefined)).toBe("No reporta");
    expect(textoCampo("")).toBe("No reporta");
    expect(textoCampo("   ")).toBe("No reporta");
  });

  it("textoCampo: con contenido devuelve el valor recortado", () => {
    expect(textoCampo("REPS-123")).toBe("REPS-123");
    expect(textoCampo("  L-99 ")).toBe("L-99");
  });

  it("textoCampo: acepta un fallback explícito (excepción de energía fotones → 'No aplica')", () => {
    expect(textoCampo(null, "No aplica")).toBe("No aplica");
    expect(textoCampo("", "No aplica")).toBe("No aplica");
  });

  it("textoFecha: vacío → 'No aplica' por defecto", () => {
    expect(textoFecha(null)).toBe("No aplica");
    expect(textoFecha(undefined)).toBe("No aplica");
    expect(textoFecha("")).toBe("No aplica");
  });

  it("textoFecha: acepta un fallback explícito ('No reporta' para licencia sin fecha marcada)", () => {
    expect(textoFecha(null, "No reporta")).toBe("No reporta");
    expect(textoFecha("", "No reporta")).toBe("No reporta");
  });

  it("textoFecha: ISO de solo día → dd/mm/aaaa sin correr el día por zona horaria", () => {
    expect(textoFecha("2027-03-15")).toBe("15/03/2027");
    expect(textoFecha("2027-03-15T00:00:00Z")).toBe("15/03/2027");
  });

  it("textoFecha: string no reconocible se devuelve tal cual", () => {
    expect(textoFecha("no sé")).toBe("no sé");
  });
});

describe("resolverAccionesTexto — fuente única del texto de Acciones Correctivas", () => {
  it("prioriza lo guardado por el usuario, recortado, sobre catálogo y fallback", () => {
    expect(resolverAccionesTexto("  Texto del usuario  ", "Del catálogo", "Fallback")).toBe(
      "Texto del usuario"
    );
  });

  it("sin lo guardado (undefined o solo espacios), usa el default del catálogo", () => {
    expect(resolverAccionesTexto(undefined, "Del catálogo", "Fallback")).toBe("Del catálogo");
    expect(resolverAccionesTexto("   ", "Del catálogo", "Fallback")).toBe("Del catálogo");
  });

  it("sin guardado ni catálogo, cae al fallback fijo", () => {
    expect(resolverAccionesTexto(undefined, undefined, "Fallback")).toBe("Fallback");
    expect(resolverAccionesTexto("", undefined, "Fallback")).toBe("Fallback");
  });
});

describe("#60 — 'No aplica' vs 'No reporta' en información de la práctica", () => {
  it("energía fotones/electrones vacía siempre muestra 'No aplica'", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("No aplica");
  });

  it("fecha de expiración de licencia: sin marcar 'sin fecha' y vacía → 'No reporta'", async () => {
    const { visita, ubicacion } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.ubicaciones_rx.update(ubicacion.id!, {
      fecha_expiracion_licencia: undefined,
      sin_fecha_expiracion_licencia: false,
    });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("No reporta");
  });

  it("fecha de expiración de licencia: con 'sin fecha' marcado → 'No aplica'", async () => {
    const { visita, ubicacion } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.ubicaciones_rx.update(ubicacion.id!, {
      fecha_expiracion_licencia: undefined,
      sin_fecha_expiracion_licencia: true,
    });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("No aplica");
  });
});

// ============================================================
//  Página "CONTENIDO" (se inserta como página 2, tras la portada) — pedido
//  de negocio: la plantilla de referencia trae un índice ahí. Se construye
//  con los mismos títulos ya renderizados (no una lista aparte hardcodeada),
//  así que cada título real aparece DOS VECES en el PDF: una en el índice,
//  otra en su propia sección.
// ============================================================
describe("Página de contenido (índice)", () => {
  it("lista los títulos de sección — cada uno aparece 2 veces en el PDF (índice + sección real)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);

    expect(text).toContain("CONTENIDO");

    const contar = (s: string) => (text.match(new RegExp(s, "g")) ?? []).length;
    expect(contar("INFORMACIÓN DE LA PRÁCTICA")).toBe(2);
    expect(contar("2\\. PRUEBAS DE CONTROL DE CALIDAD EN RADIOLOGÍA GENERAL")).toBe(2);
    expect(contar("RESUMEN DE RESULTADOS")).toBe(2);
    expect(contar("FIRMAS")).toBe(2);
  });

  it("incluye cada prueba (2.1–2.21) con su código y nombre del catálogo", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);

    // 3, no 2: además del índice y el título de la sección, el nombre de la
    // prueba también aparece como fila en la tabla "RESUMEN DE RESULTADOS".
    const contar = (s: string) => (text.match(new RegExp(s, "g")) ?? []).length;
    expect(contar("2\\.4 Exactitud y repetibilidad del tiempo de exposición")).toBe(3);
    expect(contar("2\\.21 Dosis al receptor de imagen")).toBe(3);
  });

  it("'OBSERVACIONES GENERALES' no se imprime aunque la visita tenga observaciones (deshabilitada a pedido)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    const sinObs = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(sinObs).not.toContain("OBSERVACIONES GENERALES");

    await db.visitas.update(visita!.id!, { observaciones: "Nota de campo." });
    const conObs = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(conObs).not.toContain("OBSERVACIONES GENERALES");
  });

  it("2.21: el Análisis editado no se duplica después de Acciones correctivas", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    // Con línea base (medición sin_rejilla con dosis_base_mgy) el Análisis
    // lleva además la Tabla 2.21.2; el texto editado va después de ella.
    await db.conv_raysafe_mediciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      tipo_medicion: "sin_rejilla",
      toma_numero: 1,
      programa_clinico: "Tórax AP",
      kv_nominal: 90,
      mas_nominal: 5,
      dosis_medida_mgy: 0.32,
      dosis_base_mgy: 0.319,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
    });
    const textoCustom = "Texto de analisis editado a mano por el fisico XYZ123";
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: "2.21",
      orden: 21,
      incluida: true,
      observaciones: textoCustom,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
    });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    const apariciones = text.split(textoCustom).length - 1;
    expect(apariciones).toBe(1);
  });

  it("2.21 sin valores base: el Análisis editado también se imprime, una sola vez", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const textoCustom = "Texto de analisis sin valores base QWE456";
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: "2.21",
      orden: 21,
      incluida: true,
      observaciones: textoCustom,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
    });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text.split(textoCustom).length - 1).toBe(1);
  });
});

describe("Análisis editable en cualquier prueba (observaciones de la sección)", () => {
  // El generador justifica los párrafos palabra por palabra, así que el texto
  // automático de varias líneas no queda legible en el buffer del PDF: su
  // supresión se verifica en secciones-convencional.test.ts. Acá se usan
  // textos editados de una sola línea, que sí se dibujan enteros.

  async function seedVisitaCon24(observaciones?: string) {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.conv_raysafe_mediciones.bulkAdd(
      [0.79, 0.795, 0.8].map((tiempo_medido_s, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        tipo_medicion: "principal" as const,
        grupo_numero: 1,
        toma_numero: i + 1,
        tiempo_nominal_s: 0.8,
        tiempo_medido_s,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: "2.4",
      orden: 4,
      incluida: true,
      observaciones,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
    });
    return visita!.id!;
  }

  it("2.4 con observaciones: el texto sale una sola vez, en 2.4.5 Análisis y no bajo Concepto", async () => {
    const textoCustom = "Analisis de la 2.4 editado por el fisico ABC789";
    const text = await pdfText((await generarPreInforme(await seedVisitaCon24(textoCustom)))!);

    expect(text.split(textoCustom).length - 1).toBe(1);

    const posTexto = text.indexOf(textoCustom);
    const posAnalisis = text.indexOf("2.4.5.");
    const posCriterio = text.indexOf("2.4.6.");
    expect(posAnalisis).toBeGreaterThan(-1);
    expect(posCriterio).toBeGreaterThan(posAnalisis);
    expect(posTexto).toBeGreaterThan(posAnalisis);
    expect(posTexto).toBeLessThan(posCriterio);
  });

  it("2.4 sin datos (no llega a emitir Análisis): las observaciones no se imprimen en ningún lado", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const textoCustom = "Analisis huerfano de la 2.4 JKL321";
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: "2.4",
      orden: 4,
      incluida: true,
      observaciones: textoCustom,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
    });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).not.toContain(textoCustom);
  });
});

describe("#190 — 2.4 sin tiempo nominal: la exactitud no aplica y la repetibilidad decide", () => {
  // Solo la 2.4 aplica: el concepto general depende únicamente de ella.
  // Desviación ~47 % (exactitud fallaría) con CV ~5 % (repetibilidad conforme).
  async function pdfCon24(parametros_consola: ("kv" | "ma" | "tiempo" | "mas")[] | null) {
    const { visita, equipo } = await seedGraph({
      tipoEquipo: "CONVENCIONAL",
      estadoVisita: "en_progreso",
    });
    await db.equipos.update(equipo.id!, { parametros_consola });
    await db.conv_raysafe_mediciones.bulkAdd(
      [0.4, 0.42, 0.44].map((tiempo_medido_s, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        tipo_medicion: "principal" as const,
        grupo_numero: 1,
        toma_numero: i + 1,
        tiempo_nominal_s: 0.8,
        tiempo_medido_s,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: i + 1 === 4,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    return pdfText((await generarPreInforme(visita!.id!))!);
  }

  it("consola con tiempo: la desviación hace la prueba (y el concepto general) NO FAVORABLE", async () => {
    const text = await pdfCon24(null);
    expect(text).toContain("NO FAVORABLE");
    expect(text).not.toContain("PENDIENTE");
  });

  it("consola sin tiempo: el 'No aplica' parcial no es no conforme ni pendiente → FAVORABLE", async () => {
    const text = await pdfCon24(["kv", "mas"]);
    expect(text).toContain("(FAVORABLE) Tj");
    expect(text).not.toContain("NO FAVORABLE");
    expect(text).not.toContain("PENDIENTE");
  });

  it("consola sin tiempo: el Concepto agrega el párrafo de exactitud no aplicable", async () => {
    // El párrafo justificado no queda legible entero en el buffer: se compara
    // cuántas veces aparece una palabra suya ("…se determina únicamente por la
    // repetibilidad") con y sin tiempo en la consola.
    const veces = (texto: string, marca: string) => texto.split(marca).length - 1;
    const sinTiempo = await pdfCon24(["kv", "mas"]);
    await resetTestDb();
    const conTiempo = await pdfCon24(null);
    expect(veces(sinTiempo, "determina")).toBeGreaterThan(veces(conTiempo, "determina"));
  });
});

describe("Prueba 'No aplica': motivo en Metodología y resto compactado en dos columnas", () => {
  // Una sola sección en la visita, para que cada marcador venga de esa prueba.
  // Los párrafos de varias líneas se justifican palabra por palabra y no
  // quedan legibles enteros en el buffer: se afirma sobre textos de una línea
  // o sobre palabras sueltas.
  async function pdfDeSeccion(
    codigo: string,
    campos: Partial<ConvInformeSeccion> = {}
  ): Promise<string> {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: codigo,
      orden: 1,
      incluida: false,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
      ...campos,
    });
    return pdfText((await generarPreInforme(visita!.id!))!);
  }

  const veces = (texto: string, marca: string) => texto.split(marca).length - 1;

  const MOTIVO_211 = "NO APLICA, toda vez que el equipo no cuenta con detector digital.";
  // Palabra que en la 2.12 solo aparece en la Metodología del catálogo.
  const MARCA_METODOLOGIA_212 = "Posteriormente";
  // Fragmento del Criterio de aceptación de la 2.12 (una sola línea).
  const MARCA_CRITERIO_212 = "2,4 pl/mm";

  it("la Metodología imprime el motivo predeterminado del catálogo", async () => {
    const text = await pdfDeSeccion("2.11");
    expect(text).toContain("2.11.3.");
    expect(text).toContain(MOTIVO_211);
  });

  it("la Metodología del catálogo no se imprime (sí en la misma prueba cuando aplica)", async () => {
    expect(await pdfDeSeccion("2.12", { incluida: true })).toContain(MARCA_METODOLOGIA_212);
    expect(await pdfDeSeccion("2.12")).not.toContain(MARCA_METODOLOGIA_212);
  });

  it("un motivo guardado por el físico reemplaza al predeterminado", async () => {
    const motivo = "Motivo editado por el fisico XYZ123";
    const text = await pdfDeSeccion("2.11", { metodologia_no_aplica: `  ${motivo}  ` });
    expect(veces(text, motivo)).toBe(1);
    expect(text).not.toContain(MOTIVO_211);
  });

  it("un motivo guardado en blanco cae al predeterminado", async () => {
    expect(await pdfDeSeccion("2.11", { metodologia_no_aplica: "   " })).toContain(MOTIVO_211);
  });

  it("subseccionesNoAplica: 2.8 → seis títulos numerados de .4 a .9", () => {
    expect(subseccionesNoAplica("2.8")).toEqual([
      "2.8.4. Resultados",
      "2.8.5. Análisis",
      "2.8.6. Criterio de aceptación",
      "2.8.7. Evidencia gráfica",
      "2.8.8. Concepto",
      "2.8.9. Acciones Correctivas",
    ]);
  });

  it("subseccionesNoAplica: 2.14 y 2.15 → cinco títulos, sin Evidencia gráfica", () => {
    for (const codigo of ["2.14", "2.15"]) {
      expect(subseccionesNoAplica(codigo)).toEqual([
        `${codigo}.4. Resultados`,
        `${codigo}.5. Análisis`,
        `${codigo}.6. Criterio de aceptación`,
        `${codigo}.7. Concepto`,
        `${codigo}.8. Acciones Correctivas`,
      ]);
    }
  });

  it("subseccionesNoAplica: 2.1 → Diagrama radiométrico en lugar de Evidencia gráfica", () => {
    expect(subseccionesNoAplica("2.1")).toEqual([
      "2.1.4. Resultados",
      "2.1.5. Análisis",
      "2.1.6. Criterio de aceptación",
      "2.1.7. Diagrama radiométrico",
      "2.1.8. Concepto",
      "2.1.9. Acciones Correctivas",
    ]);
  });

  it("subseccionesNoAplica: las 21 pruebas llevan Evidencia gráfica salvo 2.1, 2.14 y 2.15", () => {
    for (let i = 1; i <= 21; i++) {
      const codigo = `2.${i}`;
      const conEvidencia = subseccionesNoAplica(codigo).some((t) =>
        t.endsWith("Evidencia gráfica")
      );
      expect(conEvidencia, codigo).toBe(!["2.1", "2.14", "2.15"].includes(codigo));
    }
  });

  it("cada subsección de la grilla se imprime con su número y 'No aplica.' en todas las celdas", async () => {
    const text = await pdfDeSeccion("2.8");
    for (const n of [4, 5, 6, 7, 8, 9]) expect(text).toContain(`2.8.${n}.`);
    expect(text).not.toContain("2.8.10.");
    expect(veces(text, "(No aplica.) Tj")).toBe(6);
  });

  it("2.14: cinco celdas, sin subsección .9", async () => {
    const text = await pdfDeSeccion("2.14");
    expect(veces(text, "(No aplica.) Tj")).toBe(5);
    expect(text).toContain("2.14.8.");
    expect(text).not.toContain("2.14.9.");
  });

  it("el Criterio de aceptación del catálogo ya no se imprime (sí cuando la prueba aplica)", async () => {
    expect(await pdfDeSeccion("2.12", { incluida: true })).toContain(MARCA_CRITERIO_212);
    expect(await pdfDeSeccion("2.12")).not.toContain(MARCA_CRITERIO_212);
  });

  it("las acciones correctivas guardadas no se imprimen en una prueba no aplica", async () => {
    const acciones = "ACCIONES-MARCADOR-NO-APLICA";
    expect(await pdfDeSeccion("2.12", { acciones_correctivas: acciones })).not.toContain(acciones);
  });

  it("el veredicto 'NO APLICA' queda solo en la tabla resumen, no en el cuerpo de la prueba", async () => {
    const text = await pdfDeSeccion("2.12", { metodologia_no_aplica: "Motivo sin la marca." });
    expect(veces(text, "(NO APLICA) Tj")).toBe(1);
    expect(text).not.toContain("(NO APLICA.) Tj");
  });

  it("todas las pruebas en no aplica: el informe oficial se emite (el concepto general no queda pendiente)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita: "aprobada" });
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: false,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(veces(text, "(NO APLICA) Tj")).toBe(21);
    expect(text).not.toContain("PENDIENTE");
  });

  it("la Metodología y la grilla quedan en la misma página (el motivo no queda huérfano al pie)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: `2.${i + 1}`,
        orden: i + 1,
        incluida: false,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    // Cada página es un stream propio: si entre el título de Metodología y la
    // primera celda de la grilla hay un "endstream", quedaron en páginas distintas.
    const partidas = Array.from({ length: 21 }, (_, i) => `2.${i + 1}`).filter((codigo) => {
      const iMetodologia = text.indexOf(`(${codigo}.3. Metodolog`);
      const iGrilla = text.indexOf(`(${codigo}.4. Resultados) Tj`);
      expect(iMetodologia).toBeGreaterThan(-1);
      expect(iGrilla).toBeGreaterThan(iMetodologia);
      return text.slice(iMetodologia, iGrilla).includes("endstream");
    });
    expect(partidas).toEqual([]);
  });

  it("'No se pudo ejecutar' (#120) se imprime como antes: textos del catálogo completos y sin grilla", async () => {
    const text = await pdfDeSeccion("2.12", {
      incluida: true,
      concepto: "No_favorable_no_ejecutada",
      metodologia_no_aplica: "MOTIVO-QUE-NO-DEBE-SALIR",
    });
    expect(text).toContain(MARCA_METODOLOGIA_212);
    expect(text).toContain(MARCA_CRITERIO_212);
    expect(text).toContain("(NO EJECUTADA) Tj");
    expect(text).not.toContain("MOTIVO-QUE-NO-DEBE-SALIR");
    expect(text).not.toContain("(No aplica.) Tj");
  });
});

describe("'No aplica' automático: 2.14 y 2.15 en equipos DR (#116)", () => {
  // Misma estrategia que el describe anterior: una sola sección por visita y
  // afirmaciones sobre textos de una línea o palabras sueltas.
  async function pdfDeSeccion(
    codigo: string,
    sistemaAdquisicion: string,
    campos: Partial<ConvInformeSeccion> = {}
  ): Promise<string> {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipos.update(equipo.id!, { sistema_adquisicion: sistemaAdquisicion });
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: codigo,
      orden: 1,
      incluida: true,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
      ...campos,
    });
    return pdfText((await generarPreInforme(visita!.id!))!);
  }

  const veces = (texto: string, marca: string) => texto.split(marca).length - 1;

  // Palabra que solo aparece en el motivo automático, y palabra que en cada
  // prueba solo aparece en el Criterio de aceptación del catálogo.
  const MARCA_MOTIVO_DR = "flat";
  const MARCA_CRITERIO: Record<string, string> = { "2.14": "artefactos", "2.15": "coeficiente" };

  for (const codigo of ["2.14", "2.15"]) {
    it(`${codigo} con equipo DR y switch encendido: motivo en Metodología y grilla compacta`, async () => {
      const text = await pdfDeSeccion(codigo, "Digital");
      expect(text).toContain(`(${codigo}.4. Resultados) Tj`);
      expect(veces(text, "(No aplica.) Tj")).toBe(5);
      expect(text).toContain(MARCA_MOTIVO_DR);
      expect(text).not.toContain(MARCA_CRITERIO[codigo]);
      expect(text).not.toContain(`${codigo}.9.`);
      // El veredicto queda solo en la tabla resumen, no en el cuerpo.
      expect(veces(text, "(NO APLICA) Tj")).toBe(1);
      expect(text).not.toContain("PENDIENTE");
    });

    it(`${codigo} con equipo DR: un motivo guardado por el físico gana sobre el automático`, async () => {
      const motivo = "Motivo editado por el fisico XYZ123";
      const text = await pdfDeSeccion(codigo, "Digital", { metodologia_no_aplica: motivo });
      expect(veces(text, motivo)).toBe(1);
      expect(text).not.toContain(MARCA_MOTIVO_DR);
      expect(text).toContain(`(${codigo}.4. Resultados) Tj`);
    });

    it(`${codigo} con equipo CR y switch encendido: formato completo, como antes`, async () => {
      const text = await pdfDeSeccion(codigo, "Digitalizado");
      expect(text).toContain(MARCA_CRITERIO[codigo]);
      expect(text).not.toContain("(No aplica.) Tj");
      expect(text).not.toContain("(NO APLICA) Tj");
      expect(text).not.toContain(MARCA_MOTIVO_DR);
    });

    it(`${codigo} con equipo DR y 'No se pudo ejecutar': formato completo y NO EJECUTADA`, async () => {
      const text = await pdfDeSeccion(codigo, "Digital", {
        concepto: "No_favorable_no_ejecutada",
        metodologia_no_aplica: "MOTIVO-QUE-NO-DEBE-SALIR",
      });
      expect(text).toContain(MARCA_CRITERIO[codigo]);
      expect(text).toContain("(NO EJECUTADA) Tj");
      expect(text).not.toContain("(No aplica.) Tj");
      expect(text).not.toContain("(NO APLICA.) Tj");
      expect(text).not.toContain("(NO APLICA) Tj");
      expect(text).not.toContain("MOTIVO-QUE-NO-DEBE-SALIR");
      expect(text).not.toContain(MARCA_MOTIVO_DR);
    });
  }

  it("equipo DR con el switch apagado a mano: sigue saliendo compacta con el motivo automático", async () => {
    const text = await pdfDeSeccion("2.14", "Digital", { incluida: false });
    expect(text).toContain("(2.14.4. Resultados) Tj");
    expect(text).toContain(MARCA_MOTIVO_DR);
  });
});

describe("Estándar de documentación — márgenes, tipografía y espaciado", () => {
  /**
   * Tamaño de fuente (pt) vigente al dibujar `marca`: el último operador
   * `/Fn <size> Tf` del buffer crudo antes de la primera aparición de la marca.
   */
  function tamanoAntesDe(text: string, marca: string, ultima = false): number | undefined {
    const i = ultima ? text.lastIndexOf(marca) : text.indexOf(marca);
    if (i < 0) return undefined;
    const tfs = [...text.slice(0, i).matchAll(/\/F\d+ ([\d.]+) Tf/g)];
    return tfs.length ? Number(tfs[tfs.length - 1][1]) : undefined;
  }

  /** Coordenada x (mm) del operador `Td` que posiciona `marca`. */
  function xDe(text: string, marca: string): number | undefined {
    const i = text.indexOf(marca);
    if (i < 0) return undefined;
    const tds = [...text.slice(0, i).matchAll(/([\d.]+) ([\d.]+) Td/g)];
    return tds.length ? (Number(tds[tds.length - 1][1]) * 25.4) / 72 : undefined;
  }

  it("constantes de página: márgenes 22,5/18/21/20, ancho útil 169 y fondo 279", () => {
    expect(MARGIN_TOP).toBe(22.5);
    expect(MARGIN_BOTTOM).toBe(18);
    expect(MARGIN_LEFT).toBe(21);
    expect(MARGIN_RIGHT).toBe(20);
    expect(CONTENT_WIDTH).toBe(169);
    expect(CONTENT_TOP).toBe(22.5);
    expect(PAGE_BOTTOM).toBe(279);
  });

  it("interlineado del cuerpo: 9 pt × 1,149 × 1,12 ≈ 4,09 mm", () => {
    expect(LINE_H).toBeCloseTo(4.09, 2);
  });

  it("tamaños de fuente del estándar", () => {
    expect(FONT).toMatchObject({
      coverTitle: 22,
      h1: 13,
      h2: 11,
      h3: 9.5,
      body: 9,
      tableCaption: 8.5,
      tableHead: 8.5,
      tableBody: 8.5,
      figureCaption: 8.5,
      headerFooter: 8,
      tocTitle: 13,
      tocEntry: 9,
    });
  });

  it("espaciado antes/después (mm) del estándar", () => {
    expect(SPACE.h1.before).toBeCloseTo(4.2, 1);
    expect(SPACE.h1.after).toBeCloseTo(2.1, 1);
    expect(SPACE.h2.before).toBeCloseTo(3.2, 1);
    expect(SPACE.h2.after).toBeCloseTo(1.4, 1);
    expect(SPACE.h3.before).toBeCloseTo(2.1, 1);
    expect(SPACE.h3.after).toBeCloseTo(1.1, 1);
    expect(SPACE.paragraph.after).toBeCloseTo(2.1, 1);
    expect(SPACE.tableCaption.before).toBeCloseTo(2.8, 1);
    expect(SPACE.tableCaption.after).toBeCloseTo(1.4, 1);
    expect(SPACE.table.after).toBeCloseTo(2.8, 1);
    expect(SPACE.figureCaption.before).toBeCloseTo(1.4, 1);
    expect(SPACE.figureCaption.after).toBeCloseTo(2.8, 1);
    expect(SPACE.tocTitle.after).toBeCloseTo(4.2, 1);
  });

  it("TABLE_STYLE: 8,5 pt en encabezado y cuerpo, filas sin partir y márgenes de página", () => {
    expect(TABLE_STYLE.headStyles.fontSize).toBe(8.5);
    expect(TABLE_STYLE.bodyStyles.fontSize).toBe(8.5);
    expect(TABLE_STYLE.rowPageBreak).toBe("avoid");
    expect(TABLE_STYLE.margin).toEqual({ top: 22.5, right: 20, bottom: 18, left: 21 });
  });

  it("el PDF dibuja cada jerarquía con su tamaño: portada 22, título 1 13, título 3 9,5, pie 8", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);

    expect(tamanoAntesDe(text, "(FT-LEC-6c CONTROL")).toBe(22);
    expect(tamanoAntesDe(text, "(CONTENIDO) Tj")).toBe(13);
    // Índice primero, sección real después: se mira la última aparición.
    expect(tamanoAntesDe(text, "(INTRODUCCI", true)).toBe(13);
    const tituloPrueba = text.slice(0, text.indexOf("(2.1.1. Objetivo) Tj"));
    expect(tamanoAntesDe(tituloPrueba, "(2.1 ", true)).toBe(11);
    expect(tamanoAntesDe(text, "(2.1.1. Objetivo) Tj")).toBe(9.5);
    expect(tamanoAntesDe(text, "(Página 1 de")).toBe(8);
    expect(tamanoAntesDe(text, "(www.sievert.com.co) Tj")).toBe(8);
  });

  it("el pie de página incluye el correo y el teléfono de contacto", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);

    expect(tamanoAntesDe(text, "(estudiosycontroles@sievert.com.co) Tj")).toBe(8);
    expect(tamanoAntesDe(text, "(316 523 6658) Tj")).toBe(8);
  });

  it("el contenido arranca en el margen izquierdo de 21 mm", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(xDe(text, "(CONTENIDO) Tj")).toBeCloseTo(21, 1);
    expect(xDe(text, "(INTRODUCCI")).toBeCloseTo(21, 1);
    expect(xDe(text, "(FT-LEC-6c |")).toBeCloseTo(21, 1);
  });

  it("índice: entradas de nivel 1 y 2 a 9 pt", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    // La primera aparición de cada título es la del índice (va tras la portada).
    expect(tamanoAntesDe(text, "(1. INFORMACI")).toBe(9);
    expect(tamanoAntesDe(text, "(2.4 Exactitud")).toBe(9);
  });
});

describe("#196 — textos desde la plantilla de informe vigente", () => {
  async function publicarPlantilla(over: Record<string, unknown> = {}) {
    await db.plantillas_informe.add({
      id: randomUUID(),
      tipo_equipo: "CONVENCIONAL",
      codigo: "FT-PLANTILLA-9",
      version: 7,
      estado: "publicada",
      contenido: {
        introduccion: "INTRO-PLANTILLA-MARCADOR primer parrafo.\n\nSegundo parrafo.",
        pruebas: {
          "2.1": { objetivo: "OBJETIVO-PLANTILLA-MARCADOR" },
          "2.2": { analisis: "ANALISIS-PLANTILLA-MARCADOR" },
        },
      },
      publicada_por: "dt-1",
      publicada_en: "2026-10-01T00:00:00Z",
      ...over,
    });
  }

  it("usa la última versión publicada: código (portada y pie), introducción y textos de prueba", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await publicarPlantilla();

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("(FT-PLANTILLA-9 CONTROL");
    expect(text).toContain("(FT-PLANTILLA-9 |");
    expect(text).toContain("INTRO-PLANTILLA-MARCADOR");
    expect(text).toContain("OBJETIVO-PLANTILLA-MARCADOR");
    expect(text).not.toContain("FT-LEC-6c");
  });

  it("un borrador no se usa: sin versión publicada salen los textos del sistema", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await publicarPlantilla({ estado: "borrador", version: null, publicada_en: null });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).not.toContain("OBJETIVO-PLANTILLA-MARCADOR");
    expect(text).toContain("(FT-LEC-6c CONTROL");
  });

  it("la edición por visita gana sobre la plantilla (Análisis de la 2.2)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await publicarPlantilla();
    const seccionId = randomUUID();
    await db.conv_informe_secciones.add({
      id: seccionId,
      visita_id: visita!.id!,
      prueba_codigo: "2.2",
      orden: 2,
      incluida: true,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
    } as ConvInformeSeccion);

    const conPlantilla = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(conPlantilla).toContain("ANALISIS-PLANTILLA-MARCADOR");

    await db.conv_informe_secciones.update(seccionId, { observaciones: "ANALISIS-INGENIERO" });
    const conEdicion = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(conEdicion).toContain("ANALISIS-INGENIERO");
    expect(conEdicion).not.toContain("ANALISIS-PLANTILLA-MARCADOR");
  });

  it("no imprime el número de versión de la plantilla (es interno)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await publicarPlantilla({ version: 77 });

    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).not.toMatch(/\(Plantilla[^)]*77/);
    expect(text).not.toContain("v77");
  });
});

describe("#187 — equipo convencional portátil", () => {
  async function pdfConInstalacion(
    tipoInstalacion: "fijo" | "portatil" | undefined,
    secciones: Partial<ConvInformeSeccion>[] = []
  ): Promise<string> {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    if (tipoInstalacion) await db.equipos.update(equipo.id!, { tipo_instalacion: tipoInstalacion });
    for (const s of secciones) {
      await db.conv_informe_secciones.add({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: "2.1",
        orden: 1,
        incluida: true,
        sync_status: "synced",
        last_modified: new Date().toISOString(),
        ...s,
      } as ConvInformeSeccion);
    }
    return pdfText((await generarPreInforme(visita!.id!))!);
  }

  it("portátil: la introducción es la del portátil (P1 + párrafo de particularidades)", async () => {
    const text = await pdfConInstalacion("portatil");
    expect(text).toContain("particularidades");
    expect(text).not.toContain("efectuado");
  });

  it("fijo (y equipos sin marcar): la introducción del fijo, sin textos del portátil", async () => {
    for (const t of ["fijo", undefined] as const) {
      const text = await pdfConInstalacion(t);
      expect(text).toContain("efectuado");
      expect(text).not.toContain("particularidades");
    }
  });

  it("portátil sin foco grueso: la tabla del tubo dice 'No aplica' (fijo: 'No reporta')", async () => {
    const port = await pdfConInstalacion("portatil");
    const fijo = await pdfConInstalacion("fijo");
    // makeTubo no carga foco grueso.
    const celda = /Foco grueso \\\(mm\\\)\) Tj[^(]*\((No aplica|No reporta)\) Tj/;
    expect(port.match(celda)?.[1]).toBe("No aplica");
    expect(fijo.match(celda)?.[1]).toBe("No reporta");
  });

  it("portátil: la 2.2.4 usa la descripción de posiciones tentativas", async () => {
    const port = await pdfConInstalacion("portatil", [{ prueba_codigo: "2.2", orden: 2 }]);
    expect(port).toContain("tentativas");
    const fijo = await pdfConInstalacion("fijo", [{ prueba_codigo: "2.2", orden: 2 }]);
    expect(fijo).not.toContain("tentativas");
  });

  describe("#188 — ubicaciones fija / flotante", () => {
    async function pdfUbicacion(
      tipoInstalacion: "fijo" | "portatil",
      visitaPatch: Record<string, unknown>
    ): Promise<string> {
      const { visita, equipo, ubicacion } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
      await db.equipos.update(equipo.id!, { tipo_instalacion: tipoInstalacion });
      await db.ubicaciones_rx.update(ubicacion.id!, {
        nombre_servicio: "Servicio Imagenes",
        ubicacion_fisica: "Sala de rayos X del primer piso",
        zona_a_desc: "ZONA-A-MARCADOR",
        piso_desc: "PISO-MARCADOR-188",
        techo_desc: "TECHO-MARCADOR-188",
        ancho_m: 4.5,
        largo_m: 5,
        alto_m: 3,
      });
      await db.visitas.update(visita!.id!, visitaPatch);
      await db.conv_informe_secciones.add({
        id: randomUUID(),
        visita_id: visita!.id!,
        prueba_codigo: "2.2",
        orden: 2,
        incluida: true,
        sync_status: "synced",
        last_modified: new Date().toISOString(),
      } as ConvInformeSeccion);
      return pdfText((await generarPreInforme(visita!.id!))!);
    }

    const flotante = {
      categoria_ubicacion: "flotante",
      ubicaciones_flotantes: [
        { nombre: "UCI adultos", descripcion: "Cama 3 junto a enfermeria" },
        { nombre: "Urgencias", descripcion: "Box de reanimacion" },
      ],
    };

    it("flotante: la 2.2.4 lista cada área con su descripción en vez del párrafo de ubicación física", async () => {
      const text = await pdfUbicacion("portatil", flotante);
      expect(text).toContain("evaluadas \\(ubicaciones flotantes\\):");
      expect(text).toContain("UCI adultos: Cama 3 junto a enfermeria");
      expect(text).toContain("Urgencias: Box de reanimacion");
      expect(text).not.toContain("Sala de rayos X del primer piso");
    });

    it("flotante: no imprime zonas A–D, piso/techo ni dimensiones de la sala", async () => {
      const text = await pdfUbicacion("portatil", flotante);
      expect(text).not.toContain("ZONA-A-MARCADOR");
      expect(text).not.toContain("PISO-MARCADOR-188");
      expect(text).not.toContain("TECHO-MARCADOR-188");
      expect(text).not.toContain("Dimensiones de la sala");
    });

    it("flotante con datos viejos (solo nombres): lista los nombres", async () => {
      const text = await pdfUbicacion("portatil", {
        categoria_ubicacion: "flotante",
        ubicaciones_flotantes: ["UCI adultos", "Urgencias"],
      });
      expect(text).toContain("Ubicaciones flotantes: UCI adultos, Urgencias");
      expect(text).toMatch(/\(UCI adultos\) Tj/);
    });

    it("flotante: la portada lista las áreas en 'Área - servicio'", async () => {
      const text = await pdfUbicacion("portatil", flotante);
      expect(text).toContain("Ubicaciones flotantes: UCI adultos, Urgencias");
    });

    it("portátil en sala fija: igual que el convencional (párrafo de ubicación física)", async () => {
      const text = await pdfUbicacion("portatil", { categoria_ubicacion: "fija" });
      expect(text).toContain("Sala de rayos X del primer piso");
      expect(text).toContain("ZONA-A-MARCADOR");
      expect(text).toContain("PISO-MARCADOR-188");
      expect(text).toContain("Dimensiones de la sala");
      expect(text).not.toContain("flotantes");
    });

    it("equipo fijo con una categoría flotante vieja guardada: sin cambios", async () => {
      const text = await pdfUbicacion("fijo", flotante);
      expect(text).toContain("Sala de rayos X del primer piso");
      expect(text).toContain("Servicio Imagenes");
      expect(text).not.toContain("flotantes");
    });
  });

  it("portátil sin secciones creadas: el CAE sale 'No aplica' con el motivo del portátil", async () => {
    const text = await pdfConInstalacion("portatil");
    // "Dado que el sistema evaluado NO cuenta…" solo existe en la variante portátil.
    expect(text).toContain("Dado que");
  });

  it("portátil con el CAE reactivado por el ingeniero: la 2.17 sale con formato completo", async () => {
    const text = await pdfConInstalacion("portatil", [
      { prueba_codigo: "2.17", orden: 17, incluida: true },
    ]);
    expect(text).not.toContain("Dado que");
  });
});

describe("2.8 — concepto 'Referencia' cuando la prueba aplica", () => {
  const veces = (texto: string, marca: string) => texto.split(marca).length - 1;

  async function visitaCon28(
    campos: Partial<ConvInformeSeccion> = {},
    estadoVisita: "en_progreso" | "aprobada" = "en_progreso"
  ) {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita });
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: "2.8",
      orden: 1,
      incluida: true,
      sync_status: "synced",
      last_modified: new Date().toISOString(),
      ...campos,
    });
    return visita!.id!;
  }

  it("por defecto: 'REFERENCIA' en 2.8.8 Concepto y en el resumen, sin 'NO APLICA'", async () => {
    const visitaId = await visitaCon28();
    const text = await pdfText((await generarPreInforme(visitaId))!);
    expect(text).toContain("2.8.8.");
    expect(veces(text, "(REFERENCIA) Tj")).toBe(2);
    expect(text).not.toContain("(NO APLICA) Tj");
    // Se conserva el párrafo descriptivo y las acciones "No Aplica".
    expect(text).toContain("(No Aplica) Tj");
  });

  it("legado (conceptoReferencia28: false): conserva 'NO APLICA' en 2.8.8 y en el resumen", async () => {
    const visitaId = await visitaCon28();
    const text = await pdfText(
      (await generarPreInforme(visitaId, { conceptoReferencia28: false }))!
    );
    expect(veces(text, "(NO APLICA) Tj")).toBe(2);
    expect(text).not.toContain("REFERENCIA");
  });

  it("informe oficial con la 2.8 en Referencia: se emite y el concepto general es FAVORABLE", async () => {
    const visitaId = await visitaCon28({}, "aprobada");
    const blob = await generarPreInforme(visitaId);
    expect(blob).not.toBeNull();
    const text = await pdfText(blob!);
    expect(text).toContain("(FAVORABLE) Tj");
    expect(text).not.toContain("PENDIENTE");
    expect(text).not.toContain("NO FAVORABLE");
  });

  it("2.8 apagada: sigue siendo 'NO APLICA' (solo en el resumen)", async () => {
    const visitaId = await visitaCon28({ incluida: false });
    const text = await pdfText((await generarPreInforme(visitaId))!);
    expect(veces(text, "(NO APLICA) Tj")).toBe(1);
    expect(text).not.toContain("REFERENCIA");
  });

  it("2.8 en no aplica automático (equipo sin DAP): no es Referencia", async () => {
    const visitaId = await visitaCon28();
    await db.conv_raysafe_setup.add({
      id: randomUUID(),
      visita_id: visitaId,
      unidad_dap: "no_aplica",
    });
    const text = await pdfText((await generarPreInforme(visitaId))!);
    expect(text).not.toContain("REFERENCIA");
    expect(veces(text, "(NO APLICA) Tj")).toBe(1);
  });

  it("2.8 'no se pudo ejecutar': gana NO EJECUTADA", async () => {
    const visitaId = await visitaCon28({ concepto: "No_favorable_no_ejecutada" });
    const text = await pdfText((await generarPreInforme(visitaId))!);
    expect(text).toContain("(NO EJECUTADA) Tj");
    expect(text).not.toContain("REFERENCIA");
  });
});

// #267: una prueba "No se pudo ejecutar" deja el concepto general CONDICIONADO
// (no PENDIENTE), no bloquea la versión oficial (#243) y su motivo decide la
// leyenda del Concepto y la acción correctiva predeterminada.
describe("#267 — prueba no ejecutada: motivo y concepto CONDICIONADO", () => {
  // #267: sin motivo = falla de un componente, con los textos del módulo compartido.
  const FALLA = MOTIVOS_NO_EJECUTADA.find((m) => m.id === "falla_componente")!;

  /**
   * Visita CONVENCIONAL con todas las pruebas en No aplica salvo las indicadas
   * (así ninguna queda pendiente por falta de datos, salvo que se pida).
   */
  async function pdfCon(
    secciones: Record<string, Partial<ConvInformeSeccion>>,
    estadoVisita: "en_progreso" | "aprobada" = "en_progreso",
    extra?: (visitaId: string) => Promise<unknown>
  ) {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita });
    await db.conv_informe_secciones.bulkAdd(
      Array.from({ length: 21 }, (_, i) => {
        const codigo = `2.${i + 1}`;
        return {
          id: randomUUID(),
          visita_id: visita!.id!,
          prueba_codigo: codigo,
          orden: i + 1,
          incluida: false,
          sync_status: "synced" as const,
          last_modified: new Date().toISOString(),
          ...secciones[codigo],
        };
      })
    );
    await extra?.(visita!.id!);
    return generarPreInforme(visita!.id!);
  }
  const noEjecutada = (over: Partial<ConvInformeSeccion> = {}): Partial<ConvInformeSeccion> => ({
    incluida: true,
    concepto: "No_favorable_no_ejecutada",
    ...over,
  });

  it("versión oficial con una prueba no ejecutada SÍ se genera (antes null, #243) y dice CONDICIONADO", async () => {
    const blob = await pdfCon({ "2.12": noEjecutada() }, "aprobada");
    expect(blob).not.toBeNull();
    const texto = await pdfTextoCorrido(blob!);
    expect(texto).toContain("desempeño del equipo evaluado es: CONDICIONADO");
    expect(texto).toContain(
      "El concepto queda condicionado a la realización de la prueba que no se pudo ejecutar durante la visita, identificada como NO EJECUTADA en el resumen de resultados."
    );
    expect(texto).not.toContain("PENDIENTE");
  });

  it("dos no ejecutadas: la nota del CONDICIONADO va en plural", async () => {
    const texto = await pdfTextoCorrido(
      (await pdfCon({ "2.12": noEjecutada(), "2.13": noEjecutada() }))!
    );
    expect(texto).toContain(
      "El concepto queda condicionado a la realización de las 2 pruebas que no se pudieron ejecutar durante la visita, identificadas como NO EJECUTADA en el resumen de resultados."
    );
  });

  it("borrador solo con una no ejecutada: CONDICIONADO, sin el aviso 'Quedan 0 pruebas…'", async () => {
    const texto = await pdfTextoCorrido((await pdfCon({ "2.12": noEjecutada() }))!);
    expect(texto).toContain("es: CONDICIONADO");
    expect(texto).not.toContain("sin datos suficientes");
    expect(texto).not.toMatch(/Quedan? 0/);
  });

  it("una pendiente real y una no ejecutada: PENDIENTE y el aviso las cuenta por separado", async () => {
    const texto = await pdfTextoCorrido(
      (await pdfCon({ "2.11": { incluida: true }, "2.12": noEjecutada() }))!
    );
    expect(texto).toContain("es: PENDIENTE");
    expect(texto).toContain(
      "Queda 1 prueba sin datos suficientes para emitir concepto. El concepto definitivo del equipo se emitirá al completarla."
    );
    expect(texto).toContain(
      "Queda 1 prueba que no se pudo ejecutar. El concepto definitivo del equipo se emitirá al realizarla."
    );
  });

  it("versión oficial con una pendiente real sigue sin emitirse (null)", async () => {
    expect(await pdfCon({ "2.11": { incluida: true } }, "aprobada")).toBeNull();
  });

  it("un No conforme gana a la no ejecutada: NO FAVORABLE", async () => {
    const blob = await pdfCon(
      { "2.1": { incluida: true }, "2.12": noEjecutada() },
      "aprobada",
      (visitaId) =>
        db.conv_mediciones.add({
          id: randomUUID(),
          visita_id: visitaId,
          punto_numero: 1,
          ubicacion_descripcion: "Control",
          concepto: "No_conforme",
        })
    );
    const texto = await pdfTextoCorrido(blob!);
    expect(texto).toContain("es: NO FAVORABLE");
    expect(texto).not.toContain("CONDICIONADO");
  });

  it.each(MOTIVOS_NO_EJECUTADA.filter((m) => m.id !== "otro").map((m) => [m.id, m] as const))(
    "motivo %s: imprime su leyenda y su acción predeterminada",
    async (_, m) => {
      const texto = await pdfTextoCorrido(
        (await pdfCon({ "2.12": noEjecutada({ motivo_no_ejecutada: m.id }) }))!
      );
      expect(texto).toContain(m.leyenda);
      expect(texto).toContain(m.accion);
    }
  );

  it("motivo 'otro': la leyenda usa el detalle escrito por el ingeniero", async () => {
    const texto = await pdfTextoCorrido(
      (await pdfCon({
        "2.12": noEjecutada({
          motivo_no_ejecutada: "otro",
          motivo_no_ejecutada_detalle: "el servicio suspendió la atención",
        }),
      }))!
    );
    expect(texto).toContain(
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita: el servicio suspendió la atención. Se documenta como pendiente de realización."
    );
    expect(texto).toContain("Reprogramar la realización de la prueba una vez resuelta la causa.");
  });

  it("la acción editada por el ingeniero gana a la predeterminada del motivo", async () => {
    const texto = await pdfTextoCorrido(
      (await pdfCon({
        "2.12": noEjecutada({
          motivo_no_ejecutada: "equipo_no_disponible",
          acciones_correctivas: "ACCION-EDITADA-2-12",
        }),
      }))!
    );
    expect(texto).toContain("ACCION-EDITADA-2-12");
    expect(texto).not.toContain(
      "Coordinar con el servicio un espacio con el equipo disponible para realizar la prueba."
    );
  });

  it("sin motivo (filas anteriores): leyenda y acción de falla_componente", async () => {
    const texto = await pdfTextoCorrido((await pdfCon({ "2.12": noEjecutada() }))!);
    expect(texto).toContain(FALLA.leyenda);
    expect(texto).toContain(FALLA.accion);
  });
});

describe("#268 — 2.15 en la frontera: el concepto del pre-informe coincide con evaluacion.ts", () => {
  it("CV(EI) exactamente 10 % (10.000000000000002) → FAVORABLE, igual que el evaluador", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await db.equipos.update(equipo.id!, { sistema_adquisicion: "Digitalizado" });
    const ahora = new Date().toISOString();
    await db.conv_informe_secciones.add({
      id: randomUUID(),
      visita_id: visita!.id!,
      prueba_codigo: "2.15",
      orden: 1,
      incluida: true,
      sync_status: "synced",
      last_modified: ahora,
    });
    await db.conv_uniformidad_cr.bulkAdd(
      [6.3, 7, 7.7].map((ei, i) => ({
        id: randomUUID(),
        visita_id: visita!.id!,
        item_numero: i + 1,
        ei,
        sync_status: "synced" as const,
        last_modified: ahora,
      }))
    );
    const text = await pdfText((await generarPreInforme(visita!.id!))!);
    expect(text).toContain("(2.15.4. Resultados) Tj");
    expect(text.includes("NO FAVORABLE")).toBe(false);
    expect(text.includes("(FAVORABLE) Tj")).toBe(true);
  });
});
