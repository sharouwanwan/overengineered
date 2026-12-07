import { BlockLogic } from "shared/blockLogic/BlockLogic";
import { DeltaHistory, MAX_DELTA_SAMPLES } from "shared/blockLogic/DeltaHistory";
import { Matrix3 } from "shared/blockLogic/Matrix3";

import { BlockCreation } from "shared/blocks/BlockCreation";
import type { BlockLogicArgs, BlockLogicFullBothDefinitions } from "shared/blockLogic/BlockLogic";
import type { BlockBuilder } from "shared/blocks/Block";

const definition = {
	inputOrder: ["value", "tickBased", "reset", "window"],
	input: {
		value: {
			displayName: "Value",
			types: { number: { config: 0 }, vector3: { config: Vector3.zero }, matrix3: { config: Matrix3.zero } },
			group: "signal",
		},
		tickBased: {
			displayName: "Delaying in ticks",
			tooltip: "Measure the change and Window in logic ticks when checked, or seconds when unchecked.",
			types: { bool: { config: false } },
			connectorHidden: true,
		},
		reset: { displayName: "Reset", types: { bool: { config: false } } },
		window: {
			displayName: "Window",
			tooltip:
				"Zero gives change per second or per tick. A positive window gives total change over that interval, up to the last 1,024 samples.",
			types: { number: { config: 0, clamp: { min: 0, max: MAX_DELTA_SAMPLES, showAsSlider: false } } },
		},
	},
	output: { result: { displayName: "Result", types: ["number", "vector3", "matrix3"], group: "signal" } },
} satisfies BlockLogicFullBothDefinitions;

type SignalValue = number | Vector3 | Matrix3;

function difference(value: number, past: number, divisor: number) {
	const delta = (value - past) / divisor;
	return math.abs(delta) < math.huge ? delta : 0;
}

class Logic extends BlockLogic<typeof definition> {
	constructor(block: BlockLogicArgs) {
		super(definition, block);
		let previous: SignalValue | undefined;
		let history: DeltaHistory<SignalValue> | undefined;
		let previousTickMode: boolean | undefined;
		let previousType: string | undefined;
		let lastTick: number | undefined;
		this.onAlwaysInputs(({ value, valueType, reset, tickBased, window }, ctx) => {
			const seed =
				reset ||
				previousType !== valueType ||
				previousTickMode !== tickBased ||
				(lastTick !== undefined && ctx.tick !== lastTick + 1) ||
				(!tickBased && !(ctx.dt > 0 && ctx.dt < math.huge));
			lastTick = ctx.tick;
			previousType = valueType;
			previousTickMode = tickBased;
			const windowed = window > 0 && window < math.huge;
			let past: SignalValue = value;
			if (seed || previous === undefined) history = undefined;
			else if (windowed) {
				history ??= new DeltaHistory(previous);
				past = history.sample(value, window, tickBased, ctx.dt);
			} else {
				history = undefined;
				past = previous;
			}
			previous = value;
			const divisor = seed || tickBased || windowed ? 1 : ctx.dt;
			if (typeIs(value, "number")) this.output.result.set("number", difference(value, past as number, divisor));
			else if (typeIs(value, "Vector3")) {
				const old = past as Vector3;
				this.output.result.set(
					"vector3",
					new Vector3(
						difference(value.X, old.X, divisor),
						difference(value.Y, old.Y, divisor),
						difference(value.Z, old.Z, divisor),
					),
				);
			} else {
				const result = {} as Writable<Matrix3>;
				for (const key of Matrix3.keys) result[key] = difference(value[key], (past as Matrix3)[key], divisor);
				this.output.result.set("matrix3", result);
			}
		});
		this.onDisable(() => {
			previous = undefined;
			history = undefined;
			previousType = undefined;
		});
	}
}
export const DeltaValueBlock = {
	...BlockCreation.defaults,
	id: "deltavalue",
	displayName: "Delta Value",
	description: "Measure change per second, per logic tick, or over a chosen window.",
	search: { partialAliases: ["change", "difference", "derivative", "value delta"] },
	logic: { definition, ctor: Logic },
	modelSource: {
		model: BlockCreation.Model.fAutoCreated("DoubleGenericLogicBlockPrefab", "DELTA"),
		category: () => BlockCreation.Categories.memory,
	},
} as const satisfies BlockBuilder;
