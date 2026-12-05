import type { Extension as FromMarkdownExtension } from 'mdast-util-from-markdown';
import { splice } from 'micromark-util-chunked';
import { classifyCharacter } from 'micromark-util-classify-character';
import { resolveAll } from 'micromark-util-resolve-all';
import { constants, types } from 'micromark-util-symbol';
import type {
    Code,
    Construct,
    Effects,
    Event,
    Extension as MicromarkExtension,
    State,
    Token,
    TokenizeContext,
} from 'micromark-util-types';

import type { MarkerSyntax } from './markerSyntaxTypes';

/** Node and token names for one paired marker. */
type PairedMarkerConfig = {
    /** Character code of the marker; the delimiter is the marker doubled. */
    marker: NonNullable<Code>;
    type: 'insert' | 'mark';
    sequence: 'insertSequence' | 'markSequence';
    temporary: 'insertSequenceTemporary' | 'markSequenceTemporary';
};

type DelimiterSides = { open: boolean; close: boolean };

/**
 * Creates syntax for a doubled-marker span such as `++insert++` or `==mark==`,
 * matching Joplin's markdown-it-ins and markdown-it-mark:
 *
 * - A run of markers is split into two-character delimiters; an odd leftover
 *   marker stays literal (`+++a+++` -> `+` + insert(`a`) + `+` as plain text).
 * - Delimiters follow CommonMark flanking rules, so a run can only open when it
 *   is left-flanking and only close when it is right-flanking. `C++, x++ y` stays
 *   literal; `a++b++c` inserts `b`.
 * - A closer pairs with the nearest opener, and spans can't cross other spans
 *   (emphasis, strikethrough, other markers).
 * - Backslash escapes are handled by micromark, so `\+\+a\+\+` stays literal.
 *
 * The leftover marker of an odd run is placed after the delimiters instead of
 * before them, which doesn't change the plain text output.
 */
export function pairedMarkerSyntax(config: PairedMarkerConfig): MarkerSyntax {
    /** Whether each delimiter can open or close, from its run's flanking. */
    const delimiterSides = new WeakMap<Token, DelimiterSides>();

    const construct: Construct = {
        name: config.type,
        tokenize: tokenizePairedMarker,
        resolveAll: resolveAllPairedMarkers,
    };

    const syntax: MicromarkExtension = {
        text: { [config.marker]: construct },
        insideSpan: { null: [construct] },
    };

    const fromMarkdown: FromMarkdownExtension = {
        canContainEols: [config.type],
        enter: {
            [config.type](token) {
                this.enter({ type: config.type, children: [] }, token);
            },
        },
        exit: {
            [config.type](token) {
                this.exit(token);
            },
        },
    };

    return { syntax, fromMarkdown };

    function tokenizePairedMarker(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
        const previous = this.previous;
        const lastEvent = this.events[this.events.length - 1];
        const sequences: Token[] = [];
        let pending = 0;

        return start;

        function start(code: Code): State | undefined {
            // A run is tokenized as a whole from its first marker; an escaped
            // marker doesn't belong to the run that follows it.
            if (previous === config.marker && lastEvent?.[1].type !== types.characterEscape) {
                return nok(code);
            }

            return run(code);
        }

        function run(code: Code): State | undefined {
            if (code === config.marker) {
                if (pending === 0) effects.enter(config.temporary);
                effects.consume(code);
                pending++;

                if (pending === 2) {
                    sequences.push(effects.exit(config.temporary));
                    pending = 0;
                }

                return run;
            }

            if (pending === 1) {
                effects.exit(config.temporary).type = types.data;
            }

            if (sequences.length === 0) return nok(code);

            const before = classifyCharacter(previous);
            const after = classifyCharacter(code);
            const open = !after || (after === constants.characterGroupPunctuation && Boolean(before));
            const close = !before || (before === constants.characterGroupPunctuation && Boolean(after));

            if (!open && !close) return nok(code);

            // Shared per run so `findOpener` can reject openers from the same run.
            const sides: DelimiterSides = { open, close };
            for (const sequence of sequences) {
                delimiterSides.set(sequence, sides);
            }

            return ok(code);
        }
    }

    /**
     * Pairs each closing delimiter with the nearest preceding opener, wraps the
     * pair in a span token, and resolves the content between them with the
     * `insideSpan` constructs so nested spans can't cross this one. Unpaired
     * delimiters become plain data.
     */
    function resolveAllPairedMarkers(events: Event[], context: TokenizeContext): Event[] {
        let index = -1;

        while (++index < events.length) {
            const closeSides = getTemporarySides(events[index], 'enter');
            if (closeSides?.close) {
                const open = findOpener(events, index, closeSides);
                if (open !== -1) {
                    index = wrapPair(events, open, index, context);
                }
            }
        }

        for (const event of events) {
            if (event[1].type === config.temporary) event[1].type = types.data;
        }

        return events;
    }

    function getTemporarySides(event: Event | undefined, kind: Event[0]): DelimiterSides | undefined {
        if (event?.[0] !== kind || event[1].type !== config.temporary) return undefined;
        return delimiterSides.get(event[1]);
    }

    /** Returns the index of the exit event of the nearest opener from an earlier run, or -1. */
    function findOpener(events: Event[], closer: number, closeSides: DelimiterSides): number {
        let open = closer;
        while (open--) {
            const openSides = getTemporarySides(events[open], 'exit');
            if (openSides?.open && openSides !== closeSides) return open;
        }
        return -1;
    }

    /**
     * Replaces the events from the opener's enter (`open - 1`) to the closer's
     * exit (`close + 1`) with a wrapped span.
     * @returns The index to continue scanning from.
     */
    function wrapPair(events: Event[], open: number, close: number, context: TokenizeContext): number {
        const opener = events[open]![1];
        const closer = events[close]![1];
        opener.type = config.sequence;
        closer.type = config.sequence;

        const span: Token = {
            type: config.type,
            start: { ...opener.start },
            end: { ...closer.end },
        };

        const nextEvents: Event[] = [
            ['enter', span, context],
            ['enter', opener, context],
            ['exit', opener, context],
        ];

        const insideSpan = context.parser.constructs.insideSpan.null;
        const between = events.slice(open + 1, close);
        splice(nextEvents, nextEvents.length, 0, insideSpan ? resolveAll(insideSpan, between, context) : between);

        splice(nextEvents, nextEvents.length, 0, [
            ['enter', closer, context],
            ['exit', closer, context],
            ['exit', span, context],
        ]);

        splice(events, open - 1, close - open + 3, nextEvents);

        return open - 1 + nextEvents.length - 1;
    }
}
