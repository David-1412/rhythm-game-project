export {
    Viewport,
    Constants,
    Controls,
    keyToColourMap,
    NoteConstants,
    ColourToXPos,
    Gradients,
    StateConstants,
    tailColourMap,
    UIDisplay,
};
export type {
    ConsSequence,
    SequenceTail,
    Selector,
    Track,
    Event,
    GameState,
    State,
    Canvas,
    Action,
    Input,
    NoteSVG,
    Note,
    PitchButtonAssignment,
    SampleDict,
    NotesState,
    MenuState,
    AABBCoordinates,
    MouseCoordinates,
};
import * as Tone from "tone";

/** Constants */

const Viewport = {
    CANVAS_WIDTH: 200,
    CANVAS_HEIGHT: 400,
    MENU: {
        TOP_BUTTON: {
            minY: 300,
            maxY: 350,
        } as AABBCoordinates,
        BOTTOM_BUTTON: {
            minY: 360,
            maxY: 405,
        } as AABBCoordinates,
    },
} as const;

const Constants = {
    TICK_RATE_MS: 25,
    DEFAULT_SONG: "SleepingBeauty",
    ROCKIN_ROBIN: "RockinRobin",
    SLEEPING_BEAUTY: "SleepingBeauty",
    SEC_TO_MS: 1000,
    BUTTON_Y_POS: 350,
    NOTE_START_POS: -15,
    NOTE_BUFFER_TIME: 500,
    INPUT_BUFFER_TIME: 200,
    SCORE_BASE: 1000,
    BUTTONS: ["green", "red", "blue", "yellow"] as const,
} as const;

const StateConstants = {
    INITIAL_INPUT_BOOL: {
        green: false,
        red: false,
        blue: false,
        yellow: false,
    } as const,
    INITIAL_INPUT_TIME: {
        green: 0,
        red: 0,
        blue: 0,
        yellow: 0,
    } as const,
    INITIAL_NOTES: {
        userNotes: [],
        hitNotes: [],
        userNoteBin: [],
        pendingNotes: [],
        backgroundNotes: [],
    } as const,
};
const NoteConstants = {
    RADIUS: 0.07 * Viewport.CANVAS_WIDTH,
    TAIL_WIDTH: 10,
    TRAVEL_DISTANCE: Constants.BUTTON_Y_POS - Constants.NOTE_START_POS,
    TRAVEL_TIME: 2000,
    MOVE_PER_TICK:
        // button_y_pos - note_start_pos / (note_travel_time / tick_rate)
        (Constants.BUTTON_Y_POS - Constants.NOTE_START_POS) /
        (2000 / Constants.TICK_RATE_MS),
} as const;

const ColourToXPos: Readonly<{ [colour: string]: string }> = {
    green: "20%",
    red: "40%",
    blue: "60%",
    yellow: "80%",
} as const;

/** Button fill colours */
const Gradients: Readonly<{ [buttonColour: string]: string }> = {
    green: "url(#greenGradient)",
    red: "url(#redGradient)",
    blue: "url(#blueGradient)",
    yellow: "url(#yellowGradient)",
} as const;

/**
 * User Controls
 */
const Controls = {
    green: "KeyH", // low pitch
    red: "KeyJ",
    blue: "KeyK",
    yellow: "KeyL", // high pitch
    escape: "Escape", // return to menu
} as const;

const keyToColourMap: Readonly<{ [key: string]: string }> = {
    [Controls.green]: "green",
    [Controls.red]: "red",
    [Controls.blue]: "blue",
    [Controls.yellow]: "yellow",
} as const;

/** Button colours but slightly darker for note tails*/
const tailColourMap: Readonly<{ [buttonColour: string]: string }> = {
    green: "rgb(0, 65, 0)",
    red: "rgb(130, 0, 0)",
    blue: "rgb(0, 0, 130)",
    yellow: "rgb(130, 130, 0)",
} as const;

type Event = "keydown" | "keyup" | "keypress";

/**
 * Game state
 */

type GameState = Readonly<{
    multiplier: number;
    streak: number;
    elapsed: number;
    score: number;
    notes: NotesState;
    gameEnd: boolean;
    input: InputState;
    endTime: number;
    pitchMap: PitchButtonAssignment;
    playAudio: boolean;
    userInstrument: string;
}> &
    State;

type MenuState = Readonly<{
    mouse: Readonly<{
        position: MouseCoordinates;
        clickTime: number;
        click: boolean;
    }>;
    mouseOver: UIDisplay | null;
}> &
    State;

type State = Readonly<{
    display: UIDisplay;
    song: string;
    highscore: number;
}>;

type Input = Readonly<{ [key: string]: boolean }>;
type InputStartTime = Readonly<{ [key: string]: number }>;
type InputState = Readonly<{
    inputsPressed: Input;
    inputsMissed: Input;
    inputStart: InputStartTime;
}>;
type NotesState = Readonly<{
    userNotes: ReadonlyArray<NoteSVG>;
    hitNotes: ReadonlyArray<NoteSVG>;
    userNoteBin: ReadonlyArray<NoteSVG>;
    pendingNotes: ReadonlyArray<Note>;
    backgroundNotes: ReadonlyArray<Note>;
}>;
type PitchButtonAssignment = Readonly<{
    [key: number]: string;
}>;
type Track = Readonly<{
    notes: Array<Note>;
    pitchMap: PitchButtonAssignment;
    endTime: number;
    userInstrument: string | undefined;
}>;
interface Action {
    apply(s: GameState | MenuState): GameState | MenuState;
}
/**
 * Notes
 */

type Note = Readonly<{
    id: string;
    userPlayed: boolean;
    instrument: string;
    velocity: number;
    pitch: number;
    start: number;
    end: number;
    duration: number;
    expired: boolean;
}>;

type NoteSVG = Note &
    Readonly<{
        createTime: number;
        colour: string;
        y: number;
        x: string;
        hit: boolean;
        score: number;
        tailEnd: number | null;
    }>;

/**
 * Viewport
 */

type Canvas = Readonly<{
    svg: SVGGraphicsElement & HTMLElement;
    preview: SVGGraphicsElement & HTMLElement;
    gameover: SVGGraphicsElement & HTMLElement;
    container: HTMLElement;
}>;

/**
 * Tone
 */
type SampleDict = Readonly<{ [instrument: string]: Tone.Sampler }>;

/**
 * Cons Lazy Sequence
 */
type ConsSequence<T> = (selector: Selector<T>) => T | SequenceTail<T>;
type SequenceTail<T> = () => ConsSequence<T>;
type Selector<T> = (
    head: T,
) => (rest: () => ConsSequence<T>) => T | SequenceTail<T>;

/**
 * Menu
 */
enum UIDisplay {
    MENU,
    OPTIONS,
    PLAY,
}

type AABBCoordinates = Readonly<{
    minY: number;
    maxY: number;
}>;

type MouseCoordinates = Readonly<{
    x: number;
    y: number;
}>;
