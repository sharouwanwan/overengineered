import { BlockLogic } from "shared/blockLogic/BlockLogic";
import { inferEnumLogicType } from "shared/blockLogic/BlockLogicTypes";
import { Matrix3 } from "shared/blockLogic/Matrix3";
import { NumericalFilter } from "shared/blockLogic/NumericalFilter";
import { BlockCreation } from "shared/blocks/BlockCreation";
import type { BlockLogicArgs, BlockLogicFullBothDefinitions } from "shared/blockLogic/BlockLogic";
import type { BlockBuilder } from "shared/blocks/Block";

const definition = {
	inputOrder: ["value", "timeConstant", "mode", "tickBased", "reset"],
	input: {
		value: {
			displayName: "Value",
			types: { number: { config: 0 }, vector3: { config: Vector3.zero }, matrix3: { config: Matrix3.zero } },
			group: "signal",
		},
		timeConstant: {
			displayName: "Time Constant",
			tooltip:
				"Larger values smooth more slowly. At zero, low-pass returns the input and high-pass returns zero.",
			types: { number: { config: 0.2, clamp: { min: 0, max: 3600, showAsSlider: false } } },
		},
		mode: {
			displayName: "Mode",
			types: {
				enum: inferEnumLogicType({
					config: "low",
					elementOrder: ["low", "high"],
					elements: {
						low: { displayName: "Low-pass", tooltip: "Smooth rapid changes in the signal." },
						high: {
							displayName: "High-pass",
							tooltip: "Keep rapid changes and remove the steady component.",
						},
					},
				}),
			},
		},
		tickBased: {
			displayName: "Delaying in ticks",
			tooltip:
				"Measure Time Constant in logic ticks when checked, or seconds when unchecked. Updates every tick.",
			types: { bool: { config: false } },
			connectorHidden: true,
		},
		reset: { displayName: "Reset", types: { bool: { config: false } } },
	},
	output: { result: { displayName: "Result", types: ["number", "vector3", "matrix3"], group: "signal" } },
} satisfies BlockLogicFullBothDefinitions;
class Logic extends BlockLogic<typeof definition> {
	constructor(block: BlockLogicArgs) {
		super(definition, block);
		const filter = new NumericalFilter();
		let previousType: string | undefined;
		let lastTick: number | undefined;
		this.onAlwaysInputs(({ value, valueType, timeConstant, mode, reset, tickBased }, ctx) => {
			const seed = reset || previousType !== valueType || (lastTick !== undefined && ctx.tick !== lastTick + 1);
			lastTick = ctx.tick;
			previousType = valueType;
			filter.beginSample(timeConstant, tickBased ? 1 : ctx.dt, seed);
			const high = mode === "high";
			if (typeIs(value, "number")) this.output.result.set("number", filter.component(value, 0, high));
			else if (typeIs(value, "Vector3"))
				this.output.result.set(
					"vector3",
					new Vector3(
						filter.component(value.X, 0, high),
						filter.component(value.Y, 1, high),
						filter.component(value.Z, 2, high),
					),
				);
			else {
				const result = {} as Writable<Matrix3>;
				let i = 0;
				for (const key of Matrix3.keys) result[key] = filter.component(value[key], i++, high);
				this.output.result.set("matrix3", result);
			}
		});
		this.onDisable(() => {
			previousType = undefined;
		});
	}
}
export const NumericalFilterBlock = {
	...BlockCreation.defaults,
	id: "numericalfilter",
	displayName: "Numerical Filter",
	description: "Low-pass smoothing or high-pass filtering with a time constant in seconds or logic ticks.",
	search: { partialAliases: ["smooth", "noise", "low pass", "high pass"] },
	logic: { definition, ctor: Logic },
	modelSource: {
		model: BlockCreation.Model.fAutoCreated("DoubleGenericLogicBlockPrefab", "FILTER"),
		category: () => BlockCreation.Categories.memory,
	},
} as const satisfies BlockBuilder;
