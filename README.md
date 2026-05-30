# ⚽ La Polla de la Mesa 2026 - Quiniela Mundialista

¡Bienvenido a **La Polla de la Mesa 2026**! Esta es una aplicación web interactiva de última generación diseñada para realizar pronósticos (quinielas/polla futbolera) para la Copa Mundial de la FIFA 2026 en Canadá, México y Estados Unidos.

El sistema está desarrollado completamente del lado del cliente, ofreciendo una experiencia premium con diseño ultra-moderno (modo oscuro por defecto con acentos de luces de neón), cálculos de clasificación en tiempo real, un simulador inteligente basado en el Ranking FIFA de las selecciones y portabilidad completa de datos a través de importación y exportación de archivos JSON.

---

## 🌟 Características Principales

1. **Fase de Grupos Interactiva (72 Partidos):**
   - Panel de control para navegar fluidamente entre los **Grupos A al L**.
   - Ingreso ágil de puntuaciones. Al escribir un marcador, el sistema recalcula en tiempo real la tabla de posiciones con los criterios oficiales de la FIFA (Puntos, Diferencia de Goles, Goles a Favor, y desempate técnico de calidad).
   - Indicadores visuales intuitivos: Borde verde brillante para clasificados directos (1° y 2°), borde dorado para los mejores terceros temporales, y rojo para eliminados.

2. **Cálculo Automático de los 8 Mejores Terceros:**
   - La expansión a 48 selecciones implica un formato complejo. El sistema recopila los 12 terceros lugares, los ordena según rendimiento y determina cuáles son los 8 que avanzan a la Ronda de 32 de forma instantánea.

3. **Cuadro Final Autocompletado e Interactivo (32 Partidos):**
   - Una vez finalizada la predicción de grupos, el cuadro de la **Ronda de 32** se rellena automáticamente con los emparejamientos y nombres reales de las selecciones clasificadas.
   - ¡Progreso por Clics! Simplemente haz clic sobre la bandera o el nombre del equipo en cada tarjeta del bracket para avanzar a esa selección a la siguiente ronda (Ronda de 16, Cuartos, Semifinal, Tercer Puesto, Gran Final y Campeón).
   - El sistema posee un protector de consistencia de cascada: si alteras un pronóstico de fase de grupos o del bracket anterior, las selecciones eliminadas son purgadas aguas abajo de forma inteligente, evitando incoherencias.

4. **Simulador de Torneo con Inteligencia Deportiva:**
   - ¿No tienes tiempo para rellenar los 104 partidos a mano? Haz clic en **Simulación Rápida** en el Inicio. El simulador calculará todos los partidos usando una fórmula ponderada según el rating real de las selecciones en el ranking FIFA, arrojando marcadores sumamente realistas (ej. 2-1, 1-1, 3-0) y completando todo el bracket en un milisegundo.
   - También puedes simular grupos individuales por separado.

5. **Guardado en Navegador y Archivo Portable:**
   - La aplicación guarda todos tus cambios de forma automática en el `localStorage` del navegador.
   - En la pestaña **Guardadas**, puedes descargar tu polla como un archivo `.json` liviano. Úsalo para respaldar tus pronósticos, compartirlos con tus amigos o cargarlo en otros dispositivos e importarlo al instante.

---

## 🛠️ Tecnologías Utilizadas

- **Core HTML5:** Estructura semántica de alta fidelidad optimizada para posicionamiento SEO.
- **Vanilla CSS (Tokens de HSL y Neón):** Sistema de estilos fluido y responsivo adaptado para dispositivos móviles, tabletas y monitores de alta resolución. Uso de efectos glassmorphism de desenfoque de capa, degradados deportivos y micro-animaciones.
- **JavaScript ES6 Modular:** Lógica de negocios encapsulada, cargada dinámicamente mediante módulos nativos del navegador, sin dependencias externas pesadas.

---

## 🚀 Cómo Ejecutar el Proyecto en Local

Tienes dos opciones muy sencillas para abrir la aplicación de inmediato:

### Opción 1: Desarrollar con Vite (Recomendada)
Para aprovechar la recarga rápida en caliente (Hot Reload) y herramientas de desarrollo avanzadas:

1. **Instalar Dependencias:**
   ```bash
   npm install
   ```
2. **Iniciar el Servidor de Desarrollo:**
   ```bash
   npm run dev
   ```
3. Abre [http://localhost:5173](http://localhost:5173) en tu navegador.

### Opción 2: Abrir sin instalación (Servidor Estático)
Dado que la aplicación está hecha con HTML, CSS y JS puro, puedes ejecutarla con cualquier servidor web estático.

- **Con Python:**
  ```bash
  python3 -m http.server 8000
  ```
  Luego, abre tu navegador en `http://localhost:8000`.

- **Con VS Code:**
  Simplemente haz clic en "Go Live" si posees la extensión *Live Server*.

---

## 🏆 Criterios de Puntuación Sugeridos para Competir
En la pestaña **Reglamento** integrada dentro de la propia aplicación, se especifica el sistema recomendado para jugar con tus amigos de la mesa:

- **Resultado Exacto (Marcador y Ganador):** 5 puntos.
- **Diferencia de Goles Exacta (pero marcador diferente):** 3 puntos.
- **Acierto de Tendencia (Ganador o Empate errando goles):** 2 puntos.
- **Ronda de 32:** 5 puntos por clasificado.
- **Octavos de Final:** 10 puntos por clasificado.
- **Cuartos de Final:** 20 puntos por clasificado.
- **Semifinal:** 40 puntos por clasificado.
- **Campeón del Mundo:** 100 puntos extra.

---
*&copy; 2026 La Polla de la Mesa. Desarrollado con pasión futbolera.*
# thechicken
