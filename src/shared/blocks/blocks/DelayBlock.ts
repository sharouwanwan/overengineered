import { Strings } from "engine/shared/fixes/String.propmacro";
import { BlockLogic } from "shared/blockLogic/BlockLogic";
import { BlockConfigDefinitions } from "shared/blocks/BlockConfigDefinitions";
import { BlockCreation } from "shared/blocks/BlockCreation";
import type {
	BlockLogicArgs,
	BlockLogicFullBothDefinitions,
	BlockLogicTickContext,
} from "shared/blockLogic/BlockLogic";
import type { BlockLogicTypes } from "shared/blockLogic/BlockLogicTypes";
import type { BlockBuilder } from "shared/blocks/Block";

const definition = {
	inputOrder: ["value", "duration", "tickBased", "waitDelay"],
	input: {
		value: {
			displayName: "Value",
			types: BlockConfigDefinitions.any,
			group: "0",
			configHidden: true,
		},
		duration: {
			displayName: "Duration",
			types: {
				number: {
					config: 1,
				},
			},
		},
		tickBased: {
			displayName: "Delaying in ticks",
			tooltip: "Measure Duration in logic ticks when checked, or seconds when unchecked.",
			types: BlockConfigDefinitions.bool,
			connectorHidden: true,
		},
		waitDelay: {
			displayName: "Wait for delay",
			tooltip: "Whether to wait for delay completion before starting new one",
			types: BlockConfigDefinitions.bool,
			connectorHidden: true,
		},
	},
	output: {
		result: {
			displayName: "Result",
			types: asMap(BlockConfigDefinitions.any).keys(),
			group: "0",
		},
	},
} satisfies BlockLogicFullBothDefinitions;

type Wait = {
	left: number;
	readonly value: BlockLogicTypes.TypeListOfType<typeof definition.input.value.types>;
	readonly valueType: BlockLogicTypes.IdListOfType<typeof definition.input.value.types>;
	readonly tickBased: boolean;
};

export type { Logic as DelayBlockLogic };
class Logic extends BlockLogic<typeof definition> {
	private readonly tickWaits: Wait[] = [];

	constructor(block: BlockLogicArgs) {
		super(definition, block);

		this.on(({ value, valueType, valueChanged, duration, tickBased, waitDelay }) => {
			// should delay only when the value is changed
			if (!valueChanged || !(math.abs(duration) < math.huge)) return;
			if (waitDelay && !this.tickWaits.isEmpty()) return;

			this.tickWaits.push({ left: duration, value, valueType, tickBased });
		});

		this.onTicc(({ dt }) => {
			// Compact pending waits in order. Removing each expired entry individually
			// repeatedly shifted the rest of the queue when many expired together.
			const elapsed = dt > 0 && dt < math.huge ? dt : 0;
			let pending = 0;
			for (const wait of this.tickWaits) {
				if (!wait.tickBased) wait.left -= elapsed;
				if (wait.left <= 0) {
					this.output.result.set(wait.valueType, wait.value);
				} else {
					if (wait.tickBased) wait.left--;
					this.tickWaits[pending++] = wait;
				}
			}
			while (this.tickWaits.size() > pending) this.tickWaits.pop();
		});
	}

	getWaits(): readonly Wait[] {
		return this.tickWaits;
	}

	getDebugInfo(ctx: BlockLogicTickContext): readonly string[] {
		const minBy = <T>(arr: T[], func: (value: T) => number) => {
			let min: T | undefined = undefined;
			for (const value of arr) {
				if (min === undefined) {
					min = value;
					continue;
				}

				if (func(min) > func(value)) {
					min = value;
				}
			}

			return min;
		};

		return [
			...super.getDebugInfo(ctx),
			`Waiting ${this.tickWaits.size()} waits`,
			`Closest wait: ${Strings.pretty(minBy(this.tickWaits, (t) => t.left))}`,
		];
	}
}

export const DelayBlock = {
	...BlockCreation.defaults,
	id: "delayblock",
	displayName: "Delay Block",
	description: "Returns your value, but later",
	search: {
		partialAliases: ["wait"],
	},

	logic: { definition, ctor: Logic },
	modelSource: {
		model: BlockCreation.Model.fAutoCreated("DoubleGenericLogicBlockPrefab", "DELAY"),
		category: () => BlockCreation.Categories.other,
	},
} as const satisfies BlockBuilder;
