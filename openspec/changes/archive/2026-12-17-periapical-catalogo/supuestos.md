# Supuestos del paquete PERIAPICAL (pendientes de validar con el físico)

Fuente: `PLANTILLA PERI TECDOC 20260831.xlsx` (informe FT-LEC-6a). Cada supuesto se toma
para no detener el desarrollo y se corrige tras la revisión con Nini y el físico.
Principio rector: **las pruebas que se repiten con el CONVENCIONAL usan la misma regla**,
salvo que el protocolo intraoral fije otro umbral.

| # | Prueba | Inconsistencia en la plantilla | Supuesto adoptado | Por qué |
|---|---|---|---|---|
| 1 | 3.A.1 Levantamiento radiométrico | Supervisada 0,5 mSv/año (fórmula) vs 1 mSv/año (listado); fondo no se resta; 50 semanas fijas en la fórmula | Controlada ≤ 5 mSv/año, supervisada ≤ 0,5 mSv/año; semanas laborales editables (por defecto 50); el fondo se trata igual que en la 2.1 | Idéntico a la 2.1 del CONVENCIONAL (`grupo-a-modulo.tsx:636`) |
| 2 | 3.A.4 / 3.A.5 Tiempo y tensión | "Desviación máxima" por promedio (fórmula) vs lectura más discrepante (texto); 3.A.5 solo admite un kVp nominal | Desviación = \|promedio − nominal\| / nominal (fórmula); se evalúa por cada valor nominal (admite varios kVp) | Misma fórmula que `desvNominal` del CONVENCIONAL; evaluación por grupo como 2.4/2.5 |
| 2b | 3.A.4 Repetibilidad del tiempo | — | CV ≤ 5 % (plantilla periapical) | **Distinto del CONVENCIONAL (2.4 usa CV ≤ 10 %)**: confirmar si es intencional |
| 3 | 3.A.6 CHR | > 70 kVp: 2,5 mmAl (fórmula) vs 2,1 (texto del informe); solo se evalúa la 1ª lectura | ≤ 70 kVp → 1,5 mmAl; > 70 kVp → 2,1 mmAl; se evalúa con la misma regla de lecturas que la 2.6 | 2,1 coincide con el texto impreso y con la tabla TECDOC del CONVENCIONAL a 70 kV |
| 4 | 3.A.7 Kerma en aire incidente | Sin línea base → error (#DIV/0!) | Primera visita sin base → Conforme y el kerma medido queda como línea base del equipo; con base: ± 20 % | Igual que la 2.16 (MTF) del CONVENCIONAL: "primera medición = línea base" |
| 5 | 3.A.8 Rendimiento | "CV" = desviación estándar sin dividir por la media; resumen fijo en FAVORABLE | Repetibilidad = CV real (desviación / media) ≤ 10 %; rendimiento ≥ 25 µGy/mAs a 1 m; linealidad ≤ 10 %; concepto derivado de los tres | CV real como `cvPct` del CONVENCIONAL; nunca conceptos fijos |
| 6 | 3.A.9 Procesamiento de películas | "No aplica" (sistema digital) da NO FAVORABLE | Sistema digital → No aplica (no cuenta para el concepto general) | Igual que 2.14/2.15 del CONVENCIONAL (no aplican a DR) |
| 7 | 3.A.2 Inspección visual | El veredicto revisa solo 2 de los elementos de protección | Se evalúan todos los ítems y todos los elementos registrados | Igual que el rollup de la 2.2 del CONVENCIONAL |
| 8 | Concepto general y acciones | Fijos en "FAVORABLE" / "No se requieren acciones" | Derivados de los resultados de las 9 pruebas | Igual que `determinarConceptoGeneral` del CONVENCIONAL |

Reglas adicionales (sin inconsistencia, se explicitan):
- Prueba sin datos → **pendiente**, nunca NO FAVORABLE (la plantilla da NO FAVORABLE con
  3.A.3 / 3.A.6 / 3.A.9 vacías).
- 3.A.3: distancia foco-piel ≥ 20 cm **y** diámetro del campo ≤ 6 cm.
- Textos del informe: los de CE_NIT y el Manual de redacción, en la plantilla versionable
  (editables desde Plantillas), nunca escritos en el código.

## Supuestos adicionales (fase 2, datos) — pendientes de validar

| # | Pregunta | Supuesto adoptado |
|---|---|---|
| 9 | Con varios kVp nominales, ¿de qué serie es la línea base del kerma (3.A.7)? | La del kVp clínico (el usado para el molar superior, bloque 3) |
| 10 | ¿Una línea base por equipo o una por kVp? | Una por equipo, guardando la técnica con que se midió (kV, mA, tiempo, distancia) y la visita de origen |
| 11 | ¿Se puede reiniciar la línea base (p. ej. tras cambio de tubo)? | Sí, solo un coordinador |
| 12 | ¿La 3.A.1 usa pacientes o radiografías por semana (NR)? | Radiografías por semana, igual que la 2.1 del CONVENCIONAL (`visitas.radiografias_por_semana`) |

## Supuestos adicionales (fase 3, catálogo y evaluadores) — pendientes de validar

| # | Pregunta | Supuesto adoptado | Por qué |
|---|---|---|---|
| 13 | Disparos RaySafe con varios kVp | Se agrupan por (kV nominal, tiempo nominal); 3.A.4 y 3.A.5 evalúan cada grupo | La plantilla dice "añadir filas" por cada valor nominal (supuesto 2) |
| 14 | Bloques que alimentan 3.A.7 y 3.A.8 | 3.A.7 = bloque del molar superior (bloque 3) al kVp clínico; 3.A.8 = todos los bloques a ese kVp; manda el peor CV | La plantilla evalúa cada bloque (W48–W51) |
| 15 | ¿3.A.8 normaliza por kV? | No; el rango "60–70 kVp" es informativo | La plantilla no normaliza |
| 16 | Fórmula de 3.A.8 | Rendimiento = kerma promedio / (tiempo medido promedio × mA) × (d/100)²; linealidad = máximo entre bloques consecutivos de \|Yi−Yj\|/(Yi+Yj) | Celdas V48 y X48 de la plantilla |
| 17 | Línea base medida con otra técnica | Si kV, mAs o distancia difieren de `peri_valores_base` → pendiente con motivo, sin normalizar | Evita un NO FAVORABLE falso |
| 18 | "Digitalizado" (CR) y 3.A.9 | No aplica (solo se evalúa con película analógica) | La 3.A.9 evalúa el revelado de película |
| 19 | `PERIAPICAL_PORTATIL` | Mismo catálogo y configuración que PERIAPICAL | El TECDOC 3.A no los distingue |
| 20 | 3.A.3 con datos parciales | Un valor presente que no cumple → No conforme; ambos cumplen → Conforme; si no → pendiente | Una falla medida es definitiva |
| 21 | Resultado de 3.A.9 (verificado) | `No_visible` → Conforme; `Visible` → No conforme | CE_NIT A942: aceptable cuando NO se observa el objeto |
| 22 | CV de 3.A.5 | ≤ 5 % | Impreso en CE_NIT K672 (dato de la plantilla, no supuesto) |
