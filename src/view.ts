export { show, hide, render };
import * as Tone from "tone";
import {
    GameState,
    NoteConstants,
    Viewport,
    Canvas,
    NoteSVG,
    SampleDict,
    Note,
    Constants,
    Input,
    Gradients,
    NotesState,
    tailColourMap,
    MenuState,
    State,
    UIDisplay,
} from "./types";
import {
    attr,
    audioBufferWrapper,
    getAndTruncateNthNumber,
    isGameState,
    isMenuState,
    isNotNullOrUndefined,
    lazyRNGConsList,
} from "./util";

/** Rendering (side effects) */

/**
 * Initialises the canvas with Viewport default dimensions.
 *
 * @param svg SVG element to initialise
 * @returns Canvas object with svg, preview, gameover, and container properties
 */
const initialiseCanvas = (svg: SVGGraphicsElement & HTMLElement): Canvas => {
    svg.setAttribute("height", `${Viewport.CANVAS_HEIGHT}`);
    svg.setAttribute("width", `${Viewport.CANVAS_WIDTH}`);

    return {
        svg: svg,
        preview: document.querySelector("#svgPreview") as SVGGraphicsElement &
            HTMLElement,
        gameover: document.querySelector("#gameOver") as SVGGraphicsElement &
            HTMLElement,
        container: document.querySelector("#main") as HTMLElement,
    };
};

/** HTML Elements */
const song = document.querySelector("#songText") as HTMLElement;
const combo = document.querySelector("#comboText") as HTMLElement;
const multiplier = document.querySelector("#multiplierText") as HTMLElement;
const scoreText = document.querySelector("#scoreText") as HTMLElement;
const highScoreText = document.querySelector("#highScoreText") as HTMLElement;
const canvas = initialiseCanvas(
    document.querySelector("#svgCanvas") as SVGGraphicsElement & HTMLElement,
);

/** Menu */
const menu = document.querySelector("#menu") as SVGGraphicsElement &
    HTMLElement;
const playButton = {
    button: document.querySelector("#menuPlay") as HTMLElement,
    text: document.querySelector("#menuPlayText") as HTMLElement,
} as const;
const optionsButton = {
    button: document.querySelector("#menuOptions") as HTMLElement,
    text: document.querySelector("#menuOptionsText") as HTMLElement,
} as const;

/** Buttons */
const buttons = [
    document.querySelector("#green") as HTMLElement & SVGElement,
    document.querySelector("#red") as HTMLElement & SVGElement,
    document.querySelector("#blue") as HTMLElement & SVGElement,
    document.querySelector("#yellow") as HTMLElement & SVGElement,
];

/**
 * Displays a SVG element on the canvas. Brings to foreground.
 * @param elem SVG element to display
 */
const show = (elem: SVGGraphicsElement) => {
    elem.setAttribute("visibility", "visible");
    elem.parentNode!.appendChild(elem);
};

/**
 * Hides a SVG element on the canvas.
 * @param elem SVG element to hide
 */
const hide = (elem: SVGGraphicsElement) =>
    elem.setAttribute("visibility", "hidden");

/**
 * Creates an SVG element with the given properties.
 *
 * See https://developer.mozilla.org/en-US/docs/Web/SVG/Element for valid
 * element names and properties.
 *
 * @param namespace Namespace of the SVG element
 * @param name SVGElement name
 * @param props Properties to set on the SVG element
 * @returns SVG element
 */
const createSvgElement = (
    namespace: string | null,
    name: string,
    props: Record<string, string> = {},
) => {
    const elem = document.createElementNS(namespace, name) as SVGElement;
    Object.entries(props).forEach(([k, v]) => elem.setAttribute(k, v));
    return elem;
};

/**
 * Updates the related SVG elements of the given note.
 * Creates a note SVG if it does not exist.
 * Creates a tail SVG if note is longer than 1 second and it does not exist.
 *
 * Modelled after src/view.ts updateBodyView from:
 *      https://tgdwyer.github.io/asteroids/
 *
 * @param rootSVG SVG Canvas used as root element for all SVGs
 * @param note Note to update
 */
const updateNoteSVG = (rootSVG: HTMLElement) => (note: NoteSVG) => {
    /**
     * Creates a note SVG element.
     * @returns Note SVG element
     */
    function createNoteSVG() {
        const noteSVG = createSvgElement(rootSVG.namespaceURI, "circle", {
            r: `${NoteConstants.RADIUS}`,
            cx: note.x,
            style: `fill: ${note.colour}`,
            class: "shadow",
            id: note.id,
        });
        noteSVG.textContent = note.id.toString();
        noteSVG.classList.add("note");

        rootSVG.appendChild(noteSVG);
        return noteSVG;
    }
    /**
     * Creates a tail SVG element.
     * @param noteSVG Note to create tail for
     * @returns Tail SVG element
     */
    function createTailSVG(noteSVG: HTMLElement & SVGElement) {
        const tailSVG = createSvgElement(rootSVG.namespaceURI, "line", {
            id: `${note.id}Tail`,
            x1: note.x,
            x2: note.x,
            style: `stroke: ${tailColourMap[note.colour]}`,
        });
        tailSVG.classList.add("noteTail");

        rootSVG.appendChild(tailSVG);
        rootSVG.insertBefore(tailSVG, noteSVG);
        return tailSVG;
    }
    const noteSvg =
        (document.getElementById(note.id) as HTMLElement & SVGElement) ||
        createNoteSVG();
    attr(noteSvg, { cy: note.y });
    if (note.tailEnd) {
        const tailSvg =
            (document.getElementById(`${note.id}Tail`) as HTMLElement &
                SVGElement) || createTailSVG(noteSvg);

        if (note.hit && !tailSvg.classList.contains("activated")) {
            tailSvg.classList.add("activated");
        }

        attr(tailSvg, {
            y1: note.y.toString(),
            y2: note.tailEnd.toString(),
        });
    }
};

/**
 * Moves and removes note SVGs.
 *
 * @param notes Notes to update
 */
const processNoteSVGs = (notes: NotesState) => {
    /** move note SVGs */
    notes.userNotes.forEach(updateNoteSVG(canvas.svg));

    /** NOTE BIN CLEANUP */
    /** tail SVGs */
    notes.userNoteBin
        .filter((note: NoteSVG) => note.tailEnd)
        .map(
            (note: NoteSVG) =>
                document.getElementById(`${note.id}Tail`) as SVGElement &
                    HTMLElement,
        )
        .filter(isNotNullOrUndefined)
        .forEach((noteSVG: SVGElement) => {
            try {
                canvas.svg.removeChild(noteSVG);
            } catch (e) {
                console.log("Already removed: " + noteSVG.id);
            }
        });
    /** user note SVGs */
    notes.userNoteBin
        .map(
            (note: NoteSVG) =>
                document.getElementById(note.id) as SVGElement & HTMLElement,
        )
        .filter(isNotNullOrUndefined)
        .forEach((noteSVG: SVGElement) => {
            try {
                canvas.svg.removeChild(noteSVG);
            } catch (e) {
                console.log("Already removed: " + noteSVG.id);
            }
        });
};

/**
 * Cleans up the canvas by removing all note SVGs.
 *
 * @param state Game state
 */
const cleanUpCanvas = (state: GameState): void => {
    state.notes.userNotes
        .concat(state.notes.userNoteBin)
        .map(
            (note: NoteSVG) =>
                document.getElementById(note.id) as SVGElement & HTMLElement,
        )
        .filter(isNotNullOrUndefined)
        .forEach((noteSVG: SVGElement) => {
            try {
                canvas.svg.removeChild(noteSVG);
            } catch (e) {
                console.log("Already removed: " + noteSVG.id);
            }
        });
};

/** Audio */
/**
 * Plays a note's audio.
 *
 * @param samples Sample dictionary
 * @param note Note to play
 */
const notePlayer =
    (samples: SampleDict) =>
    (note: Note): void => {
        samples[note.instrument].triggerAttackRelease(
            Tone.Frequency(note.pitch, "midi").toNote(),
            note.duration / Constants.SEC_TO_MS,
            undefined,
            note.velocity / Constants.SEC_TO_MS,
        );
    };
/**
 * Plays or releases the audio of a note with a tail.
 *
 * @param samples Sample dictionary
 * @param note Note to play or release
 * @param play Play or release, default true
 */
const tailPlayer =
    (samples: SampleDict) =>
    (note: Note, play: boolean = true): void => {
        play
            ? samples[note.instrument].triggerAttack(
                  Tone.Frequency(note.pitch, "midi").toNote(),
                  undefined,
                  note.velocity / Constants.SEC_TO_MS,
              )
            : samples[note.instrument].triggerRelease(
                  Tone.Frequency(note.pitch, "midi").toNote(),
                  undefined,
              );
    };

/**
 * Plays a random note for missed inputs using the given seed and button index.
 *
 * @param samples Sample dictionary
 * @param userInstrument User instrument
 * @param seed Random seed
 * @param buttonIndex Button index
 */
const randomNotePlayer =
    (samples: SampleDict) =>
    (userInstrument: string) =>
    (seed: number) =>
    (buttonIndex: number): void => {
        const RNGScalar = getAndTruncateNthNumber(lazyRNGConsList(seed))(1)(
            buttonIndex,
        );

        samples[userInstrument].triggerAttackRelease(
            Tone.Frequency(
                /** random pitch 40-100 */
                RNGScalar * 60 + 40,
                "midi",
            ).toNote(),
            /** random duration 0.1-0.5 */
            RNGScalar * 0.4 + 0.1,
            undefined,
            /** random velocity? range 0.01-0.04 */
            RNGScalar * 0.04 + 0.01,
        );
    };

/**
 * Plays the audio of the notes.
 *
 * @param samples Sample dictionary
 * @param s State
 * @param verbose Debugging flag
 */
const processNoteAudio =
    (samples: SampleDict) =>
    (s: GameState): void => {
        /** play user hit notes */
        s.notes.hitNotes
            .filter((note: NoteSVG) => !note.tailEnd)
            .forEach((note: NoteSVG) => {
                notePlayer(samples)(note);
            });
        /** play tail notes */
        s.notes.hitNotes
            .filter((note: NoteSVG) => note.tailEnd && s.elapsed <= note.start)
            .forEach((note: NoteSVG) => {
                tailPlayer(samples)(note);
            });
        /** release tail notes */
        s.notes.userNoteBin
            .filter((note: NoteSVG) => note.tailEnd)
            .forEach((note: NoteSVG) => {
                tailPlayer(samples)(note, false);
            });
        /** play background notes */
        s.notes.backgroundNotes.forEach((note: Note) => {
            notePlayer(samples)(note);
        });
    };

/**
 * Highlights the buttons based on the user's input. Plays a missed input if one
 * of the user's inputs missed.
 *
 * @param missPlayer Function to play a random note for a missed input
 * @param input Inputs from the user
 * @param inputMiss Inputs that were missed
 * @param playAudio Play audio flag
 */
const processInput =
    (missPlayer: (buttonNumber: number) => void) =>
    (input: Input, inputMiss: Input, playAudio: boolean) => {
        /** Highlight buttons */
        buttons.forEach((button: HTMLElement & SVGElement, index: number) => {
            button.setAttribute(
                "fill",
                input[button.id] ? button.id : Gradients[button.id],
            );
            if (inputMiss[button.id] && playAudio) {
                missPlayer(index);
            }
        });
    };

/**
 * Displays the score of a note on the canvas and removes it after a 1 second
 * delay.
 *
 * @param note Note to display
 */
const displayNoteScore = (note: NoteSVG): void => {
    const scoreText = createSvgElement(canvas.svg.namespaceURI, "text");
    attr(scoreText, {
        x: note.x,
        y: Constants.BUTTON_Y_POS - NoteConstants.MOVE_PER_TICK,
        class: "noteScore",
    });
    scoreText.textContent = note.score.toString();
    canvas.svg.appendChild(scoreText);

    setTimeout(() => canvas.svg.removeChild(scoreText), 1000);
};

/**
 * Highlights the menu buttons on mouse over.
 *
 * @param button Current state
 */
const mouseOverEffect = (button: UIDisplay | null): void => {
    switch (button) {
        case UIDisplay.PLAY: {
            attr(playButton.button, { fill: "grey" });
            attr(optionsButton.button, { fill: "white" });
            break;
        }
        case UIDisplay.OPTIONS: {
            attr(optionsButton.button, { fill: "grey" });
            attr(playButton.button, { fill: "white" });
            break;
        }
        default: {
            attr(playButton.button, { fill: "white" });
            attr(optionsButton.button, { fill: "white" });
        }
    }
};

/**
 * Updates the menu text based on current display.
 *
 * @param display Current display
 */
const menuText = (display: UIDisplay): void => {
    if (display === UIDisplay.OPTIONS) {
        playButton.text.textContent = "Rockin Robin";
        optionsButton.text.textContent = "Sleeping Beauty";

        attr(playButton.button, { width: 160, x: 20 });
        attr(optionsButton.button, { width: 160, x: 20 });
        attr(playButton.text, { style: `font-size: 20px`, x: 35 });
        attr(optionsButton.text, {
            style: `font-size: 20px`,
            x: 22.5,
        });
    } else {
        playButton.text.textContent = "Play";
        optionsButton.text.textContent = "Songs";

        attr(playButton.button, { width: 120, x: 40 });
        attr(optionsButton.button, { width: 120, x: 40 });
        attr(playButton.text, { style: `font-size: 1em`, x: 75 });
        attr(optionsButton.text, { style: `font-size: 1em`, x: 65 });
    }
};
/**
 * Renders the current state to the canvas and induces all necessary side
 * effects.
 *
 * In MVC terms, this updates the View using the Model.
 *
 * @param samples Sample dictionary
 * @param onEnd Function to call when the game ends
 * @returns Function which takes the current State as an argument which it uses
 * to update the View and induce all necessary side effects.
 */
const render =
    (samples: SampleDict) =>
    (onEnd: (state: State) => void) =>
    (s: State): void => {
        if (isGameState(s)) renderGame(s);
        if (isMenuState(s)) renderMenu(s);
        /**
         * Renders the current menu state to the canvas.
         *
         * @param s Menu state
         */
        function renderMenu(s: MenuState): void {
            if (s.display === UIDisplay.PLAY) {
                hide(menu);
                onEnd(s);
            }
            menuText(s.display);
            mouseOverEffect(s.mouseOver);
            song.textContent = s.song;
            highScoreText.textContent = s.highscore.toString();
            combo.textContent = "...";
            multiplier.textContent = "...";
            scoreText.textContent = "...";
        }
        /**
         * Renders the current game state to the canvas.
         *
         * @param s Game state
         */
        function renderGame(s: GameState): void {
            /** GAME OVER */
            if (s.gameEnd) {
                show(menu);
                cleanUpCanvas(s);
                onEnd({ ...s, display: UIDisplay.MENU });
                return;
            }
            /** CLOSURES */
            const playMiss = randomNotePlayer(samples)(s.userInstrument)(
                s.elapsed,
            );
            const audioBuffer = audioBufferWrapper(samples);
            /** INPUT */
            audioBuffer(
                () =>
                    processInput(playMiss)(
                        s.input.inputsPressed,
                        s.input.inputsMissed,
                        s.playAudio,
                    ),
                s.userInstrument,
            );
            /** NOTES */
            /** display score text */
            s.notes.hitNotes
                .filter(
                    (note: NoteSVG) =>
                        !note.tailEnd || Math.trunc(note.tailEnd) % 10 === 0,
                )
                .forEach(displayNoteScore);

            /** create/move note svgs if game not over */
            processNoteSVGs(s.notes);

            /** AUDIO */
            if (s.playAudio) audioBuffer(() => processNoteAudio(samples)(s));

            /** Update UI text */
            song.textContent = s.song;
            combo.textContent = s.streak.toString();
            multiplier.textContent = s.multiplier.toString() + "x";
            scoreText.textContent = s.score.toString();
            highScoreText.textContent = s.highscore.toString();
        }
    };
