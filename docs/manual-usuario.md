# Cuebook: guía de uso

Cuebook lanza las pistas de un musical siguiendo el libreto en PDF: cada canción es un _cue_ anclado en la página donde entra. El espectáculo se prepara en modo **Edit** y se lanza en modo **Show**, con el botón GO.

Los textos de la app están en inglés; aquí aparecen tal cual, en negrita.

## Instalación

Descarga `Cuebook-Setup-x.y.z.exe` de la página **Releases** del repositorio y ábrelo. El instalador deja elegir si instalar solo para ti o para todos los usuarios, la carpeta y qué accesos directos crear (escritorio y menú Inicio). Al terminar puede abrir Cuebook directamente. Como el instalador no está firmado, Windows puede mostrar «Windows protegió su PC»: pulsa **Más información** y luego **Ejecutar de todas formas**.

Para actualizar, instala la versión nueva encima; las sesiones y los ajustes se conservan. Se desinstala desde **Configuración → Aplicaciones**.

## 1. Sesiones

Una sesión es una carpeta con el libreto, el audio y los cues de un espectáculo. Al abrir la app aparece la pantalla **Sessions**.

![Pantalla Sessions con el campo para el nombre, los botones Open folder e Import archive, y la lista Recent](images/sessions.png)

- **Continuar**: la tarjeta de arriba abre la última sesión que usaste.
- **Crear**: escribe el nombre en **New session** y pulsa **Create…**; elige dónde guardarla (por defecto `Documentos\MyShows`).
- **Abrir**: un clic en **Recent** (cada sesión muestra sus cues, pistas, libreto y carpeta; las que ya no existen aparecen como **folder not found** y se quitan con la ×), o **Open folder** para otra carpeta.
- **Importar**: **Import** abre un `.cuebook` exportado en otro equipo (también los `.cueshow` de versiones anteriores). También basta con hacer doble clic en el archivo: Cuebook se abre (o pasa al frente si ya lo estaba) y pregunta dónde guardar la sesión. Durante Show no pregunta nada; espera a que vuelvas a Edit.

Arriba a la derecha están la salida de audio con su botón de prueba y **Manual**, que abre este manual en una ventana aparte (también con F1, salvo en Show). Con la sesión abierta, la barra superior ofrece **Duplicate…** (copia con otro nombre), **Export…** (un `.cuebook` con todo) y **Sessions** (volver aquí).

Una sesión se abre siempre en **Edit**, en la página y el cue donde la dejaste. Si el espectáculo cambia respecto a como lo abriste, junto al nombre aparece **Modified since opened** (desaparece si deshaces hasta el estado inicial).

No hay botón de guardar: cada cambio se guarda solo y el estado se ve junto al nombre (una ruedita con **Saving…** mientras guarda y **All changes saved** al terminar). Solo se guarda la lista de cues y anotaciones (unos KB); el audio y el PDF se copian una vez al importarlos. La app guarda hasta 20 copias de seguridad, y las tareas largas (comprobar el audio al abrir, importar o exportar) muestran una barra de progreso.

## 2. Preparar el espectáculo (Edit)

En Edit hay herramientas a la izquierda, el libreto en el centro, la lista de cues a la derecha y la preescucha abajo.

![Modo Edit con las herramientas, el libreto con el cue 1 anclado, la lista de cues con sus propiedades y la forma de onda](images/edit-overview.png)

1. **Libreto**: pulsa **Script…** (abajo a la izquierda) y elige el PDF.
2. **Audio**: pulsa **Add audio…** y elige los MP3 o WAV.
3. **Cues**: elige **+ Cue** y haz clic en el libreto donde entra cada canción. Aparece un círculo numerado. **Esc** termina.

Cada cue nuevo toma la primera pista sin usar y se ordena según su posición en el libreto. Un clic en la lista lleva al cue en el PDF, y un clic en un círculo lo selecciona en la lista.

Para corregir: arrastra el círculo del cue a su nuevo sitio (también a otra página: el libreto se desplaza al acercarte al borde) y se reordena solo en la lista. Las flechas ↑ ↓ cambian el orden a mano y **Delete** lo borra.

**Bloquear.** Al pasar el ratón por un cue, una nota o un resaltado aparece un candado; púlsalo para fijarlo en el libreto y evitar moverlo sin querer. Bloqueado se puede seleccionar y editar, pero no arrastrar ni recolocar (el candado cerrado queda visible). Vuelve a pulsarlo para desbloquear.

**Cambiar el libreto.** Cuando llega una versión nueva del PDF, pulsa **Script…** y elígela. Cada cue, nota y resaltado busca en la versión nueva la línea de texto junto a la que estaba (y las de alrededor, para no confundir dos «MARÍA:») y se coloca a la misma distancia de ella, aunque haya cambiado de página. Al terminar, un resumen dice cuántos han encontrado su texto. Los que no (porque esa línea se cortó o se reescribió) quedan junto a las líneas vecinas que sí siguen, con un borde discontinuo naranja y la marca **check** en la lista: muévelos a su sitio o pulsa **Position is OK**. **Undo the change** vuelve al libreto anterior. Si el PDF es un escaneo sin texto, todo se queda en la misma página y posición, marcado para revisar. La comprobación previa de Show avisa de los cues pendientes de revisar.

También puedes anotar el libreto: **Note** añade una nota con un clic y **Highlight** resalta texto arrastrando. Ambas se ven en Show. La pestaña **Tracks** lista el audio y permite borrarlo con **Delete…**.

**Atajos de teclado en Edit.** Dentro de un campo de texto actúan sobre el texto, como siempre.

| Atajo                 | Acción                                                                            |
| --------------------- | --------------------------------------------------------------------------------- |
| Ctrl+Z                | Deshacer (un cambio rápido seguido, como escribir un nombre, cuenta como un paso) |
| Ctrl+Y o Ctrl+Shift+Z | Rehacer                                                                           |
| Ctrl+C / Ctrl+X       | Copiar / cortar el cue, la nota o el resaltado seleccionado                       |
| Ctrl+V                | Pegar: la copia aparece un poco más abajo y el cue recibe el siguiente número     |
| Ctrl+S                | Guardar ya (aunque todo se guarda solo)                                           |
| Supr                  | Borrar la nota o el resaltado seleccionado                                        |

## 3. Ajustar cues y vamps

Al seleccionar un cue, sus propiedades aparecen a la derecha y su forma de onda abajo.

![Cue 3 con el vamp activado: propiedades a la derecha y la zona Loop en verde sobre la forma de onda](images/edit-cue-vamp.png)

| Campo                | Uso                                                    |
| -------------------- | ------------------------------------------------------ |
| **Number**, **Name** | Identifican el cue en la lista y en el botón GO        |
| **Track**            | Pista que suena; una pista puede usarse en varios cues |
| **Start**            | Segundo desde el que empieza                           |
| **Volume**           | Volumen, de 0 a 100 %                                  |
| **Fade out**         | Segundos de fundido al pulsar Fade (F) en la función   |
| **Note**             | Aviso que se ve bajo GO en la función                  |

**Vamps.** Un vamp repite un tramo mientras dura algo variable, como un cambio de escena. Marca **Loop (vamp) until exited** y ajusta **Loop from** y **Loop to**, o arrastra la zona verde **Loop** en la onda. En la función se suelta con **L** y la música sigue hasta el final. Para bucles sin salto, usa WAV. En el libreto, los cues con vamp llevan el símbolo **∞** junto al nombre. Mientras un vamp suena, Show muestra el tiempo transcurrido desde el GO (**SINCE GO**) en lugar del tiempo restante.

**Descanso.** Crea un cue al final del acto con la música del descanso, marca el vamp y pulsa **Whole track** para que se repita la pista entera. Pon un **Fade out** largo (5–8 s). En la función, GO lo lanza, el contador indica cuánto lleva el descanso y, al terminar, **F** lo funde; después GO lanza el acto 2.

**Preescucha.** **Preview** o **Espacio** reproduce el cue con sus ajustes; **Espacio** otra vez pausa y **Esc** para. Un clic en la onda reproduce desde ese punto, el marcador **Start** se arrastra para cambiar el inicio y **Zoom** amplía la onda. El medidor de nivel (L/R) junto al tiempo ayuda a igualar volúmenes entre cues.

## 4. La función (Show)

Pulsa **Show** en la barra superior. En este modo no se puede editar nada, y siempre empieza desde el cue 1. Para volver, pulsa **Edit** y confirma con **Leave to Edit**: ninguna tecla confirma (Esc equivale a quedarse) y, si algo suena, se funde.

**Comprobación previa.** Antes de empezar, **Pre-show check** revisa que no falten archivos ni pistas, que la salida de audio esté conectada y que los primeros cues carguen. Pulsa **Start show**; si hay errores, puedes volver con **Back to Edit** o seguir con **Start anyway**. Hasta entonces GO no hace nada.

![Comprobación previa con el mensaje Everything is ready](images/show-preflight.png)

**Lanzar cues.** El botón GO, en ámbar, muestra el cue preparado y su nota. Al pulsar GO, ese cue suena (en verde en la lista) y el siguiente queda preparado sin lanzarse. El libreto no se mueve, para que puedas seguir la canción y bajar tú mismo; si marcas **Follow script** (arriba a la derecha, solo en Show, desmarcada por defecto), tras cada GO el libreto se desplaza hasta el siguiente cue. La opción se recuerda en cada sesión. Abajo se ven la forma de onda, el medidor de nivel (L/R) y el tiempo restante en grande.

![Show con el cue 1 sonando y el cue 2 preparado en el botón GO](images/show-playing.png)

| Tecla   | Acción                        |
| ------- | ----------------------------- |
| Espacio | GO                            |
| P       | Pausa / reanudar              |
| L       | Soltar el vamp                |
| F       | Fundido con el tiempo del cue |
| Esc     | Fundido rápido y parar        |
| ↑ / ↓   | Cambiar el cue preparado      |

Protecciones:

- Mientras un cue suena, GO no hace nada. Para pasar al siguiente, deja que termine o usa **F** (fundido) o **Esc** (parar). En pausa sí se puede lanzar el siguiente.
- Un segundo GO en menos de 0,6 s se ignora, para que un rebote del pedal no lance dos cues.
- Hacer clic en un cue o en un círculo del libreto solo lo prepara; nunca lo reproduce.
- La forma de onda solo permite saltar a otro punto en pausa.
- La pantalla no se apaga y la app funciona sin internet.

Cualquier pedal USB que envíe estas teclas funciona sin configurar nada.

## 5. Salida de audio e incidencias

**Salida de audio.** Se elige en el desplegable (abajo a la derecha en Edit, arriba a la derecha en Show) y la app la recuerda en este ordenador. Si la tarjeta se desconecta aparece un aviso en rojo, y al volver a enchufarla la app la usa de nuevo sola. En otro ordenador hay que elegirla una vez. El botón del altavoz junto al desplegable (y **Test sound** en la comprobación previa) hace sonar un tono de unos 3 s por la izquierda, otro por la derecha y otro por ambos lados (unos 9 s); al pulsarlo otra vez, o con **Esc**, se corta. No funciona mientras suena un cue.

| Si…                                  | Haz esto                                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| La app se cierra de golpe            | Reabre la sesión desde **Recent**: vuelve en Edit, sin lanzar nada. En Show, prepara el cue por el que ibas con ↑ ↓ o haciendo clic en él |
| Lanzas un cue por error              | **Esc** lo funde; con **↑** preparas el correcto                                                                                          |
| Falta un audio o ha cambiado         | Vuelve a importarlo en **Tracks** y asigna los cues afectados                                                                             |
| La sesión está en OneDrive o Dropbox | Muévela a una carpeta local antes de la función                                                                                           |
| Aparece **Save failed**              | No cierres la app; revisa el espacio en disco o los permisos de la carpeta                                                                |
| La sesión se ha dañado               | La app la recupera sola desde la última copia de seguridad                                                                                |

## Medidor de nivel

Muestra lo que la app envía a la tarjeta de sonido, por canal (izquierda y derecha), ya con el volumen del cue y los fundidos: verde, ámbar desde −12 dBFS y rojo desde −3 dBFS. El número junto al medidor es el pico reciente del canal más alto, en dBFS (−∞ en silencio), con los mismos colores. La línea fina marca el pico reciente y la luz del extremo se enciende en rojo unos segundos si la señal satura. No ve lo que ocurre después de la app (volumen de Windows, ganancia de la interfaz, la mesa): no sustituye al medidor de la mesa.

## Checklist antes de la función

- [ ] La sesión está en una carpeta local
- [ ] La tarjeta de sonido está conectada y elegida
- [ ] Cada cue se ha escuchado con su volumen y fundido
- [ ] Los vamps se han probado soltándolos con **L**
- [ ] El pedal lanza un solo GO por pulsación
- [ ] **Pre-show check** sale sin errores
- [ ] El primer cue aparece en el botón GO
