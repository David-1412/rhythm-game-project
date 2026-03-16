export {
    csvToNotes,
    trackRowToNote,
    pitchAssignment,
    processCsv,
    attr,
    isNotNullOrUndefined,
    lazyRNGConsList,
    getAndTruncateNthNumber,
    isGameState,
    isMenuState,
    audioBufferWrapper,
    trackLoadWrapper,
    createNoteStreamFromCSV,
};
import { delay, from, map, mergeMap, Observable, of, pipe } from "rxjs";
import {
    ConsSequence,
    Constants,
    GameState,
    MenuState,
    Note,
    NoteConstants,
    PitchButtonAssignment,
    SampleDict,
    Selector,
    SequenceTail,
    State,
    Track,
} from "./types";
import * as Tone from "tone";
import { NoteHandler } from "./state";
/**
 * CSV
 */
/**
 * Transform csv of a midi track into a 2D matrix where each row is a Note.
 * @param csv
 * @returns Array containing each row to be used as Notes
 */
const csvToNotes = (csv: string): Array<Note> =>
    csv
        .trim()
        .split("\n")
        .slice(1) // Remove the first row
        .map(
            (row: string, i: number): Note =>
                trackRowToNote(row.split(",").map((value) => value.trim()))(i),
        );

/**
 * Converts a row of data from a csv of a midi track to a Note object.
 *
 * @param row - The row of data representing a track.
 * @returns The converted Note object.
 */
const trackRowToNote =
    (row: Array<string>) =>
    (id: number): Note => ({
        id: id.toString(),
        userPlayed: row[0] === "True",
        instrument: row[1],
        velocity: parseInt(row[2]),
        pitch: parseInt(row[3]),
        start: parseFloat(row[4]) * Constants.SEC_TO_MS,
        end: parseFloat(row[5]) * Constants.SEC_TO_MS,
        duration:
            (parseFloat(row[5]) - parseFloat(row[4])) * Constants.SEC_TO_MS,
        expired: false,
    });

/**
 * Returns an array of Note objects that are to be played by the user.
 *
 * @param noteTrack an array of Note objects
 * @returns an array of Note objects that were played by the user
 */
const filterUserPlayedNotes = (noteTrack: Array<Note>): Array<Note> =>
    noteTrack.filter((note: Note) => note.userPlayed);

/**
 * Gets the sorted unique pitches from a note track.
 *
 * @param noteTrack an array of Note objects
 * @returns an array of unique pitches
 */
const getSortedUniquePitches = (noteTrack: Array<Note>): Array<number> =>
    Array.from(
        noteTrack.reduce(
            (acc: Set<number>, curr: Note) => acc.add(curr.pitch),
            new Set<number>(),
        ),
    ).sort((a, b) => a - b);

/**
 * Assigns a color to each pitch based on which quarter of the array it is in.
 *
 * @param pitches an array of unique pitches
 * @returns an object where each pitch is a key for its button colour
 */
const assignPitches = (pitches: Array<number>): PitchButtonAssignment => {
    const quarterOfPitches = Math.ceil(pitches.length) / 4;
    return pitches.reduce(
        (assignment: PitchButtonAssignment, pitch: number, index: number) => ({
            ...assignment,
            [pitch]:
                index < quarterOfPitches
                    ? "green"
                    : index < quarterOfPitches * 2
                      ? "red"
                      : index < quarterOfPitches * 3
                        ? "blue"
                        : "yellow",
        }),
        {} as PitchButtonAssignment, // for readability and type safety
    );
};

/**
 * Assigns button colours to pitches of user played notes for a track.
 *
 * @param noteTrack an array of Note objects
 * @returns an object where each pitch is a key for its button colour
 */
const pitchAssignment = (noteTrack: Array<Note>): PitchButtonAssignment =>
    pipe(
        filterUserPlayedNotes,
        getSortedUniquePitches,
        assignPitches,
    )(noteTrack);

/**
 * Processes a CSV of a midi track into a track object.
 *
 * @param csv a string containing a csv of a midi track
 * @returns a track object containing the notes, pitch to button map, end time, and user instrument
 */
const processCsv = pipe(
    csvToNotes,
    (notes: Array<Note>): Track =>
        ({
            notes,
            pitchMap: pitchAssignment(notes),
            endTime: notes[notes.length - 1].end,
            userInstrument: notes.find((note: Note) => note.userPlayed)
                ?.instrument, // nullable to make typescript happy
        }) as const,
);

/**
 * Creates a stream of NoteHandlers from a CSV string.
 *
 * @param csv a string containing a csv of a midi track
 * @returns an Observable of NoteHandlers
 */
const createNoteStreamFromCSV = (csv: string): Observable<NoteHandler> =>
    from(csvToNotes(csv)).pipe(
        mergeMap((note: Note) =>
            of(note).pipe(
                delay(
                    note.userPlayed
                        ? note.start
                        : note.start +
                              NoteConstants.TRAVEL_TIME -
                              Constants.NOTE_BUFFER_TIME,
                ),
                map((note: Note) => new NoteHandler(note)),
            ),
        ),
    );
/**
 * Combinators
 */
const KCombinator =
        <T, U>(x: T) =>
        (_: U): T =>
            x,
    ICombinator = <T>(x: T): T => x;
/**
 * Cons Sequence
 */
const cons =
    <T>(head: T, rest: () => ConsSequence<T>) =>
    (selector: Selector<T>) =>
        selector(head)(rest);

/** Selectors */
const head = <T>(list: ConsSequence<T>): T => list(KCombinator) as T;
const tail = <T>(list: ConsSequence<T>): SequenceTail<T> =>
    list(KCombinator(ICombinator)) as SequenceTail<T>;
/**
 * LAZY RNG SEQUENCE
 */

/**
 * RNG abstract class adopted from week 4 applied src/main.ts
 *
 * Modified to fit the use case of playing random notes on missed inputs
 */
abstract class RNG {
    // LCG using GCC's constants
    private static m = 0x80000000; // 2**31
    private static a = 1103515245;
    private static c = 12345;

    /**
     * Call `hash` repeatedly to generate the sequence of hashes.
     * @param seed
     * @returns a hash of the seed
     */
    public static hash = (seed: number) => (RNG.a * seed + RNG.c) % RNG.m;

    /**
     * Takes hash value and scales it to the range [0, 1]
     */
    public static scale = (hash: number) => Math.abs(hash / RNG.m);
}

/**
 * Generates a lazy cons sequence of random numbers
 *
 * @param seed initial seed
 * @returns a lazy cons sequence of random numbers
 */
const lazyRNGConsList = (seed: number): ConsSequence<number> =>
    cons(RNG.scale(RNG.hash(seed)), () => lazyRNGConsList(RNG.hash(seed)));

/**
 * Gets the nth number in a lazy cons sequence of random numbers and truncates
 * it to a given precision
 *
 * @param list lazy cons sequence of random numbers
 * @param precision number of decimal places
 * @param n index of the number to get
 * @returns the nth number in the sequence truncated to a given precision
 */
const getAndTruncateNthNumber =
    (list: ConsSequence<number>) =>
    (precision: number) =>
    (n: number): number => {
        if (n === 0)
            return Math.trunc(head(list) * 10 ** precision) / 10 ** precision;
        return getAndTruncateNthNumber(tail(list)())(precision)(n - 1);
    };

/**
 * Wrappers
 */

/**
 * Wraps the given function in a buffer to play audio.
 *
 * @param samples Sample dictionary
 * @param func Function to wrap
 * @param userInstrument User instrument
 */
const audioBufferWrapper =
    (samples: SampleDict) =>
    (func: () => void, userInstrument: string = ""): void => {
        Tone.ToneAudioBuffer.loaded().then(() => {
            if (userInstrument) {
            } else {
                for (const instrument in samples) {
                    samples[instrument].toDestination();
                    samples[instrument].release = 0.5;
                }
            }
            func();
        });
    };

/**
 * Loads a track from a CSV file.
 *
 * @param songName name of the song to load
 * @param func function to call with the CSV string
 */
const trackLoadWrapper = (songName: string, func: (text: string) => void) => {
    const { protocol, hostname, port } = new URL(import.meta.url);
    const baseUrl = `${protocol}//${hostname}${port ? `:${port}` : ""}`;
    // const songName = state ? state.song : Constants.SONG_NAME;
    fetch(`${baseUrl}/assets/${songName}.csv`)
        .then((response) => response.text())
        .then((csv) => {
            func(csv);
        })
        .catch((error) => console.error("Error fetching the CSV file:", error));
};

/**
 * Misc
 */

/**
 * set a number of attributes on an Element at once
 *
 * from src/view.ts attr: https://tgdwyer.github.io/asteroids/
 *
 * @param e the Element
 * @param o a property bag
 */
const attr = (e: Element, o: { [p: string]: unknown }) => {
    for (const k in o) e.setAttribute(k, String(o[k]));
};

/**
 * Type guards
 */

/**
 * from src/util.ts isNotNullOrUndefined: https://tgdwyer.github.io/asteroids/
 */
function isNotNullOrUndefined<T extends object>(
    input: null | undefined | T,
): input is T {
    return input != null;
}

/**
 * Type guards for state rendering
 */
const isGameState = (state: State): state is GameState => {
    return (state as GameState).notes !== undefined;
};

const isMenuState = (state: State): state is MenuState => {
    return (state as MenuState).mouse !== undefined;
};
