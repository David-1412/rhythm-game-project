/**
 * Inside this file you will use the classes and functions from rx.js
 * to add visuals to the svg element in index.html, animate them, and make them interactive.
 *
 * Study and complete the tasks in observable exercises first to get ideas.
 *
 * Course Notes showing Asteroids in FRP: https://tgdwyer.github.io/asteroids/
 *
 * You will be marked on your functional programming style
 * as well as the functionality that you implement.
 *
 * Document your code!
 */

import "./style.css";

import { fromEvent, interval, merge, Observable, BehaviorSubject } from "rxjs";
import { map, filter, scan, switchMap } from "rxjs/operators";
import { SampleLibrary } from "./tonejs-instruments";
import {
    Event,
    GameState,
    Controls,
    Constants,
    NoteConstants,
    SampleDict,
    StateConstants,
    MenuState,
    UIDisplay,
    State,
} from "./types";
import { reduceState, Tick, InputHandler, MouseHandler } from "./state";
import { render } from "./view";
import {
    audioBufferWrapper,
    createNoteStreamFromCSV,
    processCsv,
    trackLoadWrapper,
} from "./util";
/**
 * This is the function called on page load. Your main game loop
 * should be called here.
 */
export function main(samples: SampleDict) {
    /** Closures */
    const renderState = render(samples);
    const audioBuffer = audioBufferWrapper(samples);

    /** Mouse Input */
    const menu = document.querySelector("#menu") as SVGGraphicsElement &
        HTMLElement;
    const mouseDown$ = fromEvent<MouseEvent>(menu, "mousedown").pipe(
        map(
            (event) =>
                new MouseHandler({
                    position: { x: event.x, y: event.y },
                    clickTime: new Date().getTime(),
                    click: true,
                }),
        ),
    );

    const mouseMove$ = fromEvent<MouseEvent>(menu, "mousemove").pipe(
        filter((event: MouseEvent) => event.type !== "click"),
        map(
            (event: MouseEvent) =>
                new MouseHandler({
                    position: { x: event.x, y: event.y },
                    clickTime: 0,
                    click: false,
                }),
        ),
    );

    /** Game Tick */
    const tickAction$ = interval(Constants.TICK_RATE_MS).pipe(
        map(() => new Tick(Constants.TICK_RATE_MS)),
    );

    const initialMenuState: MenuState = {
        mouse: {
            position: { x: 0, y: 0 } as const,
            clickTime: 0,
            click: false,
        } as const,
        mouseOver: null,
        display: UIDisplay.MENU,
        highscore: 0,
        song: "RockinRobin",
    } as const;

    /** User input */
    /**
     * This function takes in an event type and a key, and returns an observable
     * of the key event.
     *
     * @param e the event type
     * @param k the key
     * @returns an observable of the key event
     */
    const key$ = (
        e: Event,
        k: String,
    ): Observable<{ code: string; pressed: boolean }> =>
        fromEvent<KeyboardEvent>(document, e).pipe(
            filter(({ code }) => code === k),
            map((event: KeyboardEvent) => ({
                code: event.code,
                pressed: event.type === "keydown" ? true : false,
            })),
        );

    // input streams
    const pressed$ = merge(
            key$("keydown", Controls.green),
            key$("keydown", Controls.red),
            key$("keydown", Controls.blue),
            key$("keydown", Controls.yellow),
            key$("keydown", Controls.escape),
        ),
        released$ = merge(
            key$("keyup", Controls.green),
            key$("keyup", Controls.red),
            key$("keyup", Controls.blue),
            key$("keyup", Controls.yellow),
        ),
        inputAction$ = merge(pressed$, released$).pipe(
            map((input) => new InputHandler(input)),
        );

    const menuLoop$ = merge(mouseDown$, mouseMove$);

    const metaState$ = new BehaviorSubject<Observable<State>>(
        menuLoop$.pipe(scan(reduceState, initialMenuState)),
    );

    /**
     * Called by switchMap in the metaState$ subscription. Used to switch the
     * subscription of metaState$ between the menu loop and the game loop upon
     * display change/end of game. Contains side effects such as loading in audio
     * and switching the stream of metaState$.
     *
     * @param state the current state of the game
     */
    const switchStream = (state: State): void => {
        if (state.display === UIDisplay.PLAY) {
            audioBuffer(() => {
                trackLoadWrapper(state.song, (csv: string) => {
                    const track = processCsv(csv);
                    const initialGameState: GameState = {
                        gameEnd: false,
                        playAudio: false,
                        elapsed: -NoteConstants.TRAVEL_TIME, // begin 2 sec early to account for TRAVEL_TIME
                        score: 0,
                        streak: 0,
                        multiplier: 1.0,
                        notes: StateConstants.INITIAL_NOTES,
                        input: {
                            inputsPressed: StateConstants.INITIAL_INPUT_BOOL,
                            inputsMissed: StateConstants.INITIAL_INPUT_BOOL,
                            inputStart: StateConstants.INITIAL_INPUT_TIME,
                        },
                        endTime: track.endTime,
                        pitchMap: track.pitchMap,
                        userInstrument: track.userInstrument || "", // empty string to make typescript happy
                        display: state.display,
                        song: state.song,
                        highscore: state.highscore,
                    } as const;
                    const gameLoop$ = merge(
                        tickAction$,
                        inputAction$,
                        createNoteStreamFromCSV(csv),
                    ).pipe(scan(reduceState, initialGameState));

                    metaState$.next(gameLoop$);
                });
            });
        } else {
            metaState$.next(
                menuLoop$.pipe(
                    scan(
                        reduceState,
                        state
                            ? {
                                  ...initialMenuState,
                                  song: state.song,
                                  highscore: state.highscore,
                              }
                            : initialMenuState,
                    ),
                ),
            );
        }
    };

    /**
     * Game State
     *
     * BehaviorSubject is used to store the current state of the game.
     * It is a type of Observable that emits the current value and allows
     * for subscriptions to receive updates when the value changes.
     *
     * switchStream is used to switch between the menu loop and the game loop.
     */
    metaState$
        .pipe(switchMap((stream: Observable<State>) => stream))
        .subscribe(renderState((state: State) => switchStream(state)));
}

// The following simply runs your main function on window load.  Make sure to leave it in place.
// You should not need to change this, beware if you are.
if (typeof window !== "undefined") {
    // Load in the instruments and then start your game!
    const samples = SampleLibrary.load({
        instruments: [
            "bass-electric",
            "violin",
            "piano",
            "trumpet",
            "saxophone",
            "trombone",
            "flute",
        ], // SampleLibrary.list,
        baseUrl: "samples/",
    });
    // Song loading moved to switchStream
    main(samples);
}
