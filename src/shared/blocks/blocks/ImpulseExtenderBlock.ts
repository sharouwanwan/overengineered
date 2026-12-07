import { InstanceBlockLogic } from "shared/blockLogic/BlockLogic";
import { BlockCreation } from "shared/blocks/BlockCreation";
import type { BlockLogicFullBothDefinitions, InstanceBlockLogicArgs } from "shared/blockLogic/BlockLogic";
import type { BlockBuilder, BlockModelSource } from "shared/blocks/Block";

const definition = {
	input: {
		input: {
			displayName: "Input",
			tooltip: "Wire source impulse here",
			types: {
				bool: {
					config: false,
				},
			},
		},
		length: {
			displayName: "New impulse length",
			tooltip: "Length of the new impulse",
			types: {
				number: {
					config: 2,
				},
			},
		},
		tickBased: {
			displayName: "Delaying in ticks",
			tooltip: "Measure impulse length in logic ticks when checked, or seconds when unchecked.",
			types: {
				bool: {
					config: true,
				},
			},
			connectorHidden: true,
		},
	},
	output: {
		result: {
			displayName: "Extended impulse",
			types: ["bool"],
		},
	},
} satisfies BlockLogicFullBothDefinitions;

export type { Logic as ImpulseExtenderBlockLogic };
class Logic extends InstanceBlockLogic<typeof definition> {
	constructor(block: InstanceBlockLogicArgs) {
		super(definition, block);

		let remaining = 0;
		let inTicks = false;
		const len = this.initializeInputCache("length");
		const state = this.initializeInputCache("input");
		const tickBased = this.initializeInputCache("tickBased");

		this.onTicc(({ dt }) => {
			if (state.tryGet()) {
				const length = len.tryGet() ?? 0;
				inTicks = tickBased.tryGet() ?? true;
				remaining = length > 0 && length < math.huge ? length : 0;
				// The triggering tick is the first tick of the pulse.
				this.output.result.set("bool", true);
				return;
			}
			if (remaining > 0) remaining -= inTicks ? 1 : dt > 0 && dt < math.huge ? dt : 0;
			this.output.result.set("bool", remaining > 1e-9);
		});
		this.onDisable(() => {
			remaining = 0;
		});
	}
}

export const ImpulseExtenderBlock = {
	...BlockCreation.defaults,
	id: "impulseextender",
	displayName: "Impulse Extender",
	description: "Extends pulse to specified amount of ticks or seconds.",

	modelSource: {
		model: BlockCreation.Model.fAutoCreated("GenericLogicBlockPrefab", "ImpExt"),
		category: () => BlockCreation.Categories.other,
	} satisfies BlockModelSource,
	logic: { definition, ctor: Logic },
} as const satisfies BlockBuilder;
