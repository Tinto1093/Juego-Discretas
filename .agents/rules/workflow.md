# Workflow del Motor Web — *How to Sell Mushrooms Online*

## 1. Modo Ponytail Activo (`full`)
- Sigue la skill `.agents/skills/ponytail/SKILL.md` (nivel `full` por defecto, salvo que el usuario indique `lite`, `ultra` u `off`) para toda tarea de código en este motor:
  - Antes de editar, ubica llamadores, tests y exports afectados en `src/core/graph/`, `src/simulation/`, `src/render/` y `src/ui/`.
  - Aplica el cambio mínimo completo reutilizando las utilidades y estructuras existentes, manteniendo **cero dependencias en runtime** y sin crear abstracciones especulativas.
  - Cuando dejes un atajo con límite conocido, documéntalo en una línea con `shortcut: <límite>, <cuándo escalar>`.
  - Cierra toda lógica nueva no trivial con pruebas unitarias en `tests/` (`npm test` y `npm run build` en verde).

## 2. Skills del Motor Disponibles en `.agents/skills/`
- **`vitest`** (`.agents/skills/vitest/SKILL.md`): consultar al redactar o refactorizar pruebas en `tests/`.
- **`vite`** (`.agents/skills/vite/SKILL.md`): consultar para configuración de build (`vite.config.ts`), assets estáticos en `public/` o empaquetado.
- **`game-engine`** (`.agents/skills/game-engine/SKILL.md`): consultar para patrones de bucle 2D (`requestAnimationFrame`), colisiones, tilemaps y render Canvas 2D (ignorando recomendaciones de frameworks externos como Phaser/Three.js, ya que el proyecto usa Canvas 2D puro).
- **`pixelfx`** (`.agents/skills/pixelfx/SKILL.md`): consultar para arte y efectos/partículas pixel art con el ciclo *borrador → renderizar → inspeccionar → refinar* (exportando PNGs/hojas o portando lógica pura sin añadir dependencias en runtime). **Guardrail:** omitir la sección 5 (no instalar `@patchgg/cli` ni publicar en `patch.gg`; el despliegue oficial sigue siendo GitHub Pages).

## 3. Regla de Seguridad para Nuevas Skills
- Antes de agregar cualquier skill nueva adicional a `.agents/skills/`, auditarla obligatoriamente con `.agents/skills/skill-inspector/SKILL.md` y reportar su veredicto (`APPROVE` / `CAUTION` / `REJECT`).

## 4. Sincronización Obligatoria con GitHub (`origin`)
- **SIEMPRE** antes de editar, hacer `pull` o hacer `push`, ejecutar `git fetch origin` y revisar el estado respecto a `origin/main` y las ramas remotas.
- Si no hay cambios nuevos de compañeros más allá de lo editado localmente, hacer `push` normal al repositorio.
- Si un compañero editó o subió cambios, inspeccionar qué hizo (`git log HEAD..origin/main`, `git diff --stat`), resumírselo al usuario y decidir en base a eso antes de integrar o pushear.
