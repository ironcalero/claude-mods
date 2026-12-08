# Mods para Claude Code

Tres mods para Claude Code (app de escritorio y terminal) que se ven encima del cuadro de mensaje:

| Mod | Qué hace | ¿Gasta tokens? |
| --- | --- | --- |
| **contador-gasto** | Muestra siempre lo que llevas gastado en la sesión: coste en €, tokens totales y en qué se va el gasto (caché leída, caché escrita, salida), actualizado mientras Claude trabaja. Botón **Historial** (o `/gasto`) con el gasto de cada sesión. | No |
| **mejorar-prompt** | Botón **✨ Mejorar prompt**: reescribe tu borrador como un prompt claro (tarea, contexto, requisitos, preguntas, resultado esperado). Con **Deshacer mejora** recuperas el original. | Sí, una llamada corta a Sonnet cada vez que pulsas el botón |
| **model-hint** | Mientras escribes, sugiere qué modelo (Haiku, Sonnet u Opus) y qué nivel de esfuerzo conviene para esa petición. | No |

Puedes instalar los tres o solo los que quieras.

## Instalación

Necesitas Claude Code actualizado (probado con la 2.1.330 y la 2.1.335; con la 2.1.247 no funcionan). Comprueba la tuya con `claude --version` y actualízala con `claude update`. Los mods se instalan para tu usuario, así que después funcionan en todas tus sesiones nuevas.

### Opción A: pídeselo a Claude

Abre una sesión de Claude Code y pega esto:

> Instala los mods de Claude Code del marketplace `ironcalero/claude-mods`: añade el marketplace y luego instala los plugins `contador-gasto`, `mejorar-prompt` y `model-hint` a nivel de usuario. Usa `claude plugin marketplace add ironcalero/claude-mods` y `claude plugin install <nombre>@claude-mods --scope user` desde la terminal. Cuando termine, dime que abra una sesión nueva para verlos.

### Opción B: desde la terminal

En cualquier terminal (PowerShell, bash, la de la Raspberry Pi…):

```
claude plugin marketplace add ironcalero/claude-mods
claude plugin install contador-gasto@claude-mods --scope user
claude plugin install mejorar-prompt@claude-mods --scope user
claude plugin install model-hint@claude-mods --scope user
```

O, dentro de una sesión de Claude Code en la terminal:

```
/plugin install contador-gasto --marketplace ironcalero/claude-mods
```

(contesta `y` para añadir el marketplace y pulsa Enter para instalarlo a nivel de usuario; repite con `mejorar-prompt` y `model-hint`).

### Opción C: desde la app de escritorio

Pulsa **+** junto al cuadro de mensaje → **Plugins** → **Add marketplace** y escribe `ironcalero/claude-mods`. Después, **Add plugin** para cada mod.

### En otra máquina (Raspberry Pi, servidor por SSH…)

Las sesiones que se ejecutan en otra máquina usan los plugins instalados **en esa máquina**. Entra en ella por SSH y repite la Opción B allí.

## Actualizar

Cuando haya cambios en este repositorio:

```
claude plugin marketplace update claude-mods
claude plugin update contador-gasto@claude-mods
claude plugin update mejorar-prompt@claude-mods
claude plugin update model-hint@claude-mods
```

Abre una sesión nueva para usar la versión nueva.

## Desinstalar

```
claude plugin uninstall <nombre>@claude-mods
```

## Detalles

- **Coste en €:** es la estimación que hace Claude Code en dólares con las tarifas de cada modelo, pasada a euros con un cambio fijo de 0,92 (`EUR_PER_USD` en `plugins/contador-gasto/hooks/register.tsx`). La factura real puede variar. Con un plan de suscripción, la cifra indica lo que costaría pagando por uso.
- **Caché leída:** en cada paso Claude vuelve a leer la conversación desde la caché. Cada token leído así es muy barato, pero son tantos que en sesiones largas suelen ser la mayor parte del gasto.
- **Reparto en %:** usa los precios de cada modelo, que están en `plugins/contador-gasto/hooks/precios.ts`. Si sale un modelo nuevo, hay que añadirlo ahí.
- **Sesiones reanudadas:** al abrir una sesión ya empezada, el contador lee su registro y cuenta también lo gastado antes.
- **Historial:** se guarda en cada máquina por separado.
- **Orden:** el contador-gasto ordena la franja así: gasto arriba, Mejorar prompt después y la sugerencia de modelo al final.
- **Sugerencia de modelo:** se basa en palabras clave, no en una IA, así que es orientativa. Las reglas están en `plugins/model-hint/hooks/suggest.ts`.
