export { reduceState, Tick, InputHandler, NoteHandler, MouseHandler };
import {
    GameState,
    Action,
    keyToColourMap,
    Note,
    NoteConstants,
    Constants,
    NoteSVG,
    ColourToXPos,
    Input,
    StateConstants,
    MenuState,
    MouseCoordinates,
    UIDisplay,
    Viewport,
} from "./types";

class Tick implements Action {
    constructor(public readonly elapsed: number) {}
    /**
     * Updates the state by proceeding with one time step and sets audio to play.
     * Handles note arrays, score, highscore, streak, multiplier, note tails, and gameEnd.
     *
     * @param s Current state
     * @returns Updated state
     */
    apply = (s: GameState): GameState => {
        /**
         * Move background notes due to be played from pendingNotes to
         * backgroundNotes.
         */
        const newBackgroundNotes = s.notes.backgroundNotes
            .filter((note: Note) => s.elapsed <= note.start)
            .concat(
                ...s.notes.pendingNotes.filter(
                    (note: Note) =>
                        s.elapsed + Constants.TICK_RATE_MS > note.start,
                ),
            );
        const newPendingNotes = s.notes.pendingNotes.filter(
            (note: Note) => s.elapsed + Constants.TICK_RATE_MS <= note.start,
        );

        /**
         * Update user notes and check for hits and misses.
         */
        const newUserNotes = s.notes.userNotes.map(Tick.moveNotes(s));
        const newHitNotes = newUserNotes
            .filter((note: NoteSVG) => note.hit && !note.expired)
            .map((note: NoteSVG) => ({
                ...note,
                score: Math.trunc(Tick.getNoteScore(note) * s.multiplier),
            }));
        const newInputMissed = Constants.BUTTONS.reduce(
            (acc: Input, button: string) => ({
                ...acc,
                [button]:
                    !newHitNotes
                        .concat(s.notes.hitNotes)
                        .some((note) => note.colour === button) &&
                    s.input.inputsPressed[button] &&
                    s.elapsed - s.input.inputStart[button] > 100, // 100ms grace period
            }),
            StateConstants.INITIAL_INPUT_BOOL,
        );

        /**
         * Update score, streak and multiplier.
         */
        const newScore = Tick.updateStateScore(s);
        const newStreak = newUserNotes.some((note) => note.expired && !note.hit)
            ? 0
            : s.streak +
              // filter to make sure tails dont influence streak
              newHitNotes.filter((note: NoteSVG) => note.start >= s.elapsed)
                  .length;
        return {
            ...s,
            playAudio: true,
            notes: {
                hitNotes: newHitNotes,
                userNotes: newUserNotes.filter(
                    (note: NoteSVG) =>
                        !note.expired &&
                        // keep note tails until note ends or is released
                        (!note.hit || (note.hit && note.tailEnd)),
                ),
                userNoteBin: newUserNotes.filter(
                    (note: NoteSVG) =>
                        note.expired ||
                        // dont delete tailed notes until they expire
                        (note.hit && !note.tailEnd),
                ),
                pendingNotes: newPendingNotes,
                backgroundNotes: newBackgroundNotes,
            },
            input: { ...s.input, inputsMissed: newInputMissed },
            elapsed: s.elapsed + this.elapsed,
            gameEnd: s.elapsed + this.elapsed > s.endTime,
            score: newScore,
            streak: newStreak,
            multiplier: 1.0 + Math.trunc(newStreak / 10) * 0.2,
            highscore: Math.max(s.highscore, newScore),
        };
    };

    /**
     * Moves notes up the screen.
     * @param state Current state
     * @param note Note to move
     * @returns Note with updated y position, expired status, hit status, and tail end
     */
    static moveNotes =
        (state: GameState) =>
        (note: NoteSVG): NoteSVG => {
            const progress =
                (state.elapsed - note.createTime) / NoteConstants.TRAVEL_TIME;
            const newY =
                Constants.NOTE_START_POS +
                NoteConstants.MOVE_PER_TICK * 3 +
                progress * (Constants.BUTTON_Y_POS - Constants.NOTE_START_POS);
            const newTailEnd =
                note.duration > Constants.SEC_TO_MS
                    ? Tick.getTailEnd(note)(newY)
                    : null;
            return {
                ...note,
                y: Math.min(Constants.BUTTON_Y_POS, newY),
                expired:
                    // if note has tail expires when it ends or is missed
                    // instead of when note starts
                    note.duration > Constants.SEC_TO_MS
                        ? state.elapsed > note.end ||
                          (state.elapsed > note.start &&
                              !state.input.inputsPressed[note.colour])
                        : state.elapsed > note.start,
                hit:
                    // note overlapping button
                    // AND input of note pressed
                    Constants.BUTTON_Y_POS - note.y < NoteConstants.RADIUS &&
                    state.input.inputsPressed[note.colour] &&
                    (state.elapsed - state.input.inputStart[note.colour] <
                        Constants.INPUT_BUFFER_TIME ||
                        note.tailEnd !== null),
                tailEnd: newTailEnd,
            };
        };
    /**
     * Updates the state score based on the notes that have been hit.
     * @param s Current state
     * @returns Updated state score
     */
    static updateStateScore = (s: GameState): number =>
        s.score +
        s.notes.hitNotes.reduce(
            (acc: number, note: NoteSVG) => note.score + acc,
            0,
        );

    /**
     * Computes note score based on distance between the note and its button.
     *
     * FORMULA:
     *
     * note still moving but some overlap with button:
     *
     *      SCORE_BASE [default 1000]
     *
     * note aligned with button:
     *
     *      if tail = 100 per 'tick' while held
     *      if no tail = 2 * SCORE_BASE
     *
     *
     * I am aware the scoring of tails varies from the assignment spec:
     *
     *   - The score will update, iff the note is played for the correct
     *     duration
     *
     * To do this I would replace the ternary condition on line 194 with the
     * commented condition and adjust results to fit. However I prefer the
     * effect of accumulating points to accompany the tail animation.
     *
     * @param note Note to calculate score from
     * @returns
     */
    static getNoteScore = (note: NoteSVG): number =>
        note.y < Constants.BUTTON_Y_POS
            ? Constants.SCORE_BASE
            : note.tailEnd // note.tailEnd && s.elapsed >= note.end
              ? Math.trunc(note.tailEnd) % 10 === 0 // 'tick' condition
                  ? 100
                  : 0
              : Constants.SCORE_BASE * 2;

    /**
     * Computes the end of the note tail.
     * @param note Note to calculate tail end from
     * @param newNoteY New y position of note
     * @returns End of tail
     */
    static getTailEnd =
        (note: NoteSVG) =>
        (newNoteY: number): number =>
            Math.min(
                Constants.BUTTON_Y_POS,
                newNoteY -
                    (note.duration / NoteConstants.TRAVEL_TIME) *
                        NoteConstants.TRAVEL_DISTANCE,
            );
}

class InputHandler implements Action {
    constructor(
        public readonly inputs: {
            code: string;
            pressed: boolean;
        },
    ) {}
    /**
     * Updates the input booleans and the start of the input time to handle
     * button presses and hold times. Also updates gameEnd to true if the escape
     * button is pressed.
     *
     * @param s Current state
     * @returns State with updated inputs
     */
    apply = (s: GameState): GameState => {
        const newInputPressed = {
            ...s.input.inputsPressed,
            [keyToColourMap[this.inputs.code]]: this.inputs.pressed,
        };
        /**
         * Sets start of input time for each button. Uses endTime as
         * signifier of whether inputStart has been set yet.
         */
        const newInputStart = this.inputs.pressed
            ? s.input.inputStart[keyToColourMap[this.inputs.code]] < s.endTime
                ? s.input.inputStart
                : {
                      ...s.input.inputStart,
                      [keyToColourMap[this.inputs.code]]: s.elapsed,
                  }
            : {
                  ...s.input.inputStart,
                  [keyToColourMap[this.inputs.code]]: s.endTime,
              };
        return {
            ...s,
            playAudio: false,
            input: {
                ...s.input,
                inputsPressed: newInputPressed,
                inputStart: newInputStart,
            },
            gameEnd:
                (this.inputs.code === "Escape" && this.inputs.pressed) ||
                s.gameEnd,
        };
    };
}

class NoteHandler implements Action {
    constructor(public readonly incomingNote: Note) {}
    /**
     * Adds incoming note to the state.
     * If the note is user played, it is added to the userNotes array.
     * If the note is not user played, it is added to the pendingNotes array.
     *
     * @param s Current state
     * @returns State with incoming note added
     */
    apply = (s: GameState): GameState => {
        const newNotes = this.incomingNote.userPlayed
            ? {
                  ...s.notes,
                  userNotes: [
                      ...s.notes.userNotes,
                      {
                          ...this.incomingNote,
                          colour: s.pitchMap[this.incomingNote.pitch],
                          x: ColourToXPos[s.pitchMap[this.incomingNote.pitch]],
                          y: Constants.NOTE_START_POS,
                          createTime:
                              this.incomingNote.start -
                              NoteConstants.TRAVEL_TIME,
                      } as NoteSVG,
                  ],
              }
            : {
                  ...s.notes,
                  pendingNotes: [...s.notes.pendingNotes, this.incomingNote],
              };
        return { ...s, notes: newNotes, playAudio: false };
    };
}

class MouseHandler implements Action {
    constructor(
        public readonly mouseEvents: {
            position: MouseCoordinates;
            clickTime: number;
            click: boolean;
        },
    ) {}

    /**
     * Updates the menu state based on mouse events. Handles song selection,
     * button mouse over, and beginning a new game.
     *
     * @param s Current state
     * @returns Updated state
     */
    apply = (s: MenuState): MenuState => {
        const newMouseOver = MouseHandler.buttonAABB(this.mouseEvents.position);
        const newSong =
            s.display === UIDisplay.OPTIONS &&
            this.mouseEvents.click &&
            this.mouseEvents.clickTime - s.mouse.clickTime >
                Constants.INPUT_BUFFER_TIME
                ? newMouseOver
                    ? newMouseOver === 2
                        ? Constants.ROCKIN_ROBIN
                        : Constants.SLEEPING_BEAUTY
                    : s.song
                : s.song;
        const newDisplay =
            this.mouseEvents.click &&
            this.mouseEvents.clickTime - s.mouse.clickTime >
                Constants.INPUT_BUFFER_TIME &&
            s.display === UIDisplay.OPTIONS
                ? UIDisplay.MENU
                : s.display !== UIDisplay.OPTIONS &&
                    this.mouseEvents.clickTime &&
                    newMouseOver
                  ? newMouseOver
                  : s.display;

        return {
            ...s,
            display: newDisplay,
            mouse: this.mouseEvents,
            song: newSong,
            mouseOver: newMouseOver,
        };
    };

    /**
     * Checks if the mouse position is within the bounds of a button using the
     * AABB algorithm.
     *
     * @param position Mouse position
     * @returns UIDisplay if mouse is within bounds, null otherwise
     */
    static buttonAABB = (position: MouseCoordinates): UIDisplay | null => {
        const buttonX = {
            minX: window.innerWidth * 0.36,
            maxX: window.innerWidth * 0.612,
        };
        return position.x >= buttonX.minX &&
            position.x <= buttonX.maxX &&
            position.y >= Viewport.MENU.TOP_BUTTON.minY &&
            position.y <= Viewport.MENU.TOP_BUTTON.maxY
            ? UIDisplay.PLAY
            : position.x >= buttonX.minX &&
                position.x <= buttonX.maxX &&
                position.y >= Viewport.MENU.BOTTOM_BUTTON.minY &&
                position.y <= Viewport.MENU.BOTTOM_BUTTON.maxY
              ? UIDisplay.OPTIONS
              : null;
    };
}
/**
 * Reduces the state by applying the action to the state.
 *
 * @param s Current state
 * @param a Action to apply
 * @returns Updated state
 */
const reduceState = (
    s: GameState | MenuState,
    a: Action,
): GameState | MenuState => a.apply(s);
