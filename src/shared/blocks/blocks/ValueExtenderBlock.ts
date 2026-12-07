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
	inputOrder: ["value", "duration", "tickBased"],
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
	private wait?: Wait;

	constructor(block: BlockLogicArgs) {
		super(definition, block);

		// Expire the old value before accepting a change on the same tick.
		this.onTicc(({ dt }) => {
			const wait = this.wait;
			if (!wait) return;
			wait.left -= wait.tickBased ? 1 : dt > 0 && dt < math.huge ? dt : 0;
			if (wait.left <= 1e-9) {
				this.wait = undefined;
				this.output.result.unset();
			}
		});
		this.on(({ value, valueType, valueChanged, duration, tickBased }) => {
			if (!valueChanged || this.wait || !(duration > 0 && duration < math.huge)) return;
			this.wait = { left: duration, value, valueType, tickBased };
			this.output.result.set(valueType, value);
		});
		this.onDisable(() => {
			this.wait = undefined;
			this.output.result.unset();
		});
	}

	getDebugInfo(ctx: BlockLogicTickContext): readonly string[] {
		return [
			//
			...super.getDebugInfo(ctx),
			`Wait: ${Strings.pretty(this.wait)}`,
		];
	}
}

export const ValueExtenderBlock = {
	...BlockCreation.defaults,
	id: "valueextender",
	displayName: "Value Extender",
	description: "Hold a changed value for the configured duration, then clear the output.",
	search: {
		partialAliases: ["wait"],
	},

	logic: { definition, ctor: Logic },
	modelSource: {
		model: BlockCreation.Model.fAutoCreated("DoubleGenericLogicBlockPrefab", "EXTEND"),
		category: () => BlockCreation.Categories.other,
	},
} as const satisfies BlockBuilder;
