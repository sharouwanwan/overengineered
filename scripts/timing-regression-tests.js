const assert = require("node:assert/strict");

module.exports = function testTiming(load, Vector3) {
	let exponentials = 0;
	const math = {
		abs: Math.abs,
		huge: Infinity,
		floor: Math.floor,
		clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
		exp(x) {
			exponentials++;
			return Math.exp(x);
		},
	};
	const globals = {
		math,
		Vector3,
		typeIs: (v, t) => (t === "number" ? typeof v === "number" : v instanceof Vector3),
		asMap: (obj) => ({ keys: () => Object.keys(obj) }),
	};
	const { Matrix3 } = load("src/shared/blockLogic/Matrix3.ts", {}, globals);
	class Stub {
		constructor() {
			this.output = {
				result: {
					unset: () => {
						this.result = undefined;
					},
					set: (type, value) => {
						this.result = { type, value };
					},
				},
			};
		}
		onAlwaysInputs(fn) {
			this.step = fn;
		}
		onDisable(fn) {
			this.disable = fn;
		}
		on(fn) {
			this.change = fn;
		}
		onTicc(fn) {
			this.tick = fn;
		}
		initializeInputCache(key) {
			return { tryGet: () => this.inputs[key] };
		}
	}
	const modules = {
		"engine/shared/fixes/String.propmacro": {},
		"shared/blockLogic/BlockLogic": { BlockLogic: Stub, InstanceBlockLogic: Stub },
		"shared/blockLogic/BlockLogicTypes": { inferEnumLogicType: (v) => v },
		"shared/blockLogic/Matrix3": { Matrix3 },
		"shared/blockLogic/NumericalFilter": load("src/shared/blockLogic/NumericalFilter.ts", {}, globals),
		"shared/blockLogic/DeltaHistory": load("src/shared/blockLogic/DeltaHistory.ts", {}, globals),
		"shared/blocks/BlockConfigDefinitions": { BlockConfigDefinitions: { any: { number: {} }, bool: {} } },
		"shared/blocks/BlockCreation": {
			BlockCreation: { defaults: {}, Model: { fAutoCreated() {} }, Categories: {} },
		},
	};
	function block(name) {
		const { definition, ctor } = load("src/shared/blocks/blocks/" + name + ".ts", modules, globals)[name].logic;
		assert.equal(definition.input.tickBased.displayName, "Delaying in ticks");
		assert.equal(definition.input.tickBased.connectorHidden, true);
		if (name === "DeltaValueBlock") assert.equal(definition.input.window.types.number.config, 0);
		return new ctor({});
	}
	function run(logic, value, options = {}, dt = 0.1, ticks = 1) {
		const valueType = typeof value === "number" ? "number" : value instanceof Vector3 ? "vector3" : "matrix3";
		logic.clock = (logic.clock ?? 0) + ticks;
		logic.step(
			{ value, valueType, tickBased: false, timeConstant: 2, window: 0, mode: "low", reset: false, ...options },
			{ tick: logic.clock, dt },
		);
		assert.equal(logic.result.type, valueType);
		return logic.result.value;
	}
	const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " != " + b);
	const ticks = { tickBased: true };
	const filter = block("NumericalFilterBlock");
	const weight = 1 - Math.exp(-0.5);
	const matrix = { ...Matrix3.identity, m12: 4, m33: -2 };
	run(filter, Matrix3.zero, ticks, 0.01);
	const filtered = run(filter, matrix, ticks, 0.2);
	for (const key of Matrix3.keys) close(filtered[key], matrix[key] * weight);
	assert.equal(exponentials, 1);
	close(run(filter, matrix, { ...ticks, mode: "high" }).m12, 4 * Math.exp(-1));
	assert.equal(run(filter, 5), 5);
	close(run(filter, 10), 5 + 5 * (1 - Math.exp(-0.05)));
	assert.equal(run(filter, 100, { reset: true, mode: "high" }), 0);
	assert.equal(run(filter, 40, { timeConstant: 0 }), 40);
	assert.equal(run(filter, 12, {}, 0.1, 2), 12);
	filter.disable();
	assert.equal(run(filter, 0), 0);
	const vector = new Vector3(2, 3, -5);
	run(filter, Vector3.zero, ticks);
	close(run(filter, vector, ticks).Z, -5 * weight);

	const delta = block("DeltaValueBlock");
	assert.equal(run(delta, 1), 0);
	assert.equal(run(delta, 3, {}, 0.25), 8);
	assert.equal(run(delta, 6, ticks), 0);
	assert.equal(run(delta, 8, ticks, 0), 2);
	assert.equal(run(delta, 8, ticks), 0);
	assert.equal(run(delta, 42, ticks, 0.1, 2), 0);
	assert.equal(run(delta, NaN, ticks), 0);
	assert.equal(run(delta, 5, ticks), 0);
	assert.equal(run(delta, 6, ticks), 1);
	assert.equal(run(delta, 6), 0);
	assert.equal(run(delta, 9, {}, 0), 0);
	assert.equal(run(delta, 10, {}, 0.5), 2);
	const window = { window: 0.3 };
	assert.equal(run(delta, 1, { ...window, reset: true }), 0);
	assert.equal(run(delta, 3, window, 0.1), 2);
	assert.equal(run(delta, 7, window, 0.2), 6);
	assert.equal(run(delta, 10, window, 0.1), 7);
	assert.equal(run(delta, 12, window, 0.15), 9);
	assert.equal(run(delta, 13, { window: 0.01 }, 0.2), 1);
	assert.equal(run(delta, 15, {}, 0.5), 4);
	delta.disable();
	assert.equal(run(delta, 100, window), 0);
	const twoTicks = { ...ticks, window: 2.9 };
	run(delta, Matrix3.zero, twoTicks);
	run(delta, Matrix3.identity, twoTicks);
	const diff = run(delta, matrix, twoTicks);
	for (const key of Matrix3.keys) assert.equal(diff[key], matrix[key]);
	assert.equal(run(delta, matrix, { ...twoTicks, reset: true }).m11, 0);
	assert.equal(run(delta, Matrix3.zero, twoTicks).m12, -4);
	assert.equal(run(delta, vector, twoTicks).Y, 0);
	assert.equal(run(delta, Vector3.zero, twoTicks).Y, -3);

	// Compare against an independent linear scan through several complete ring wraps.
	const { MAX_DELTA_SAMPLES: cap } = modules["shared/blockLogic/DeltaHistory"];
	assert.equal(cap, 1024);
	for (const tickBased of [true, false]) {
		const times = [0];
		run(delta, 0, { tickBased, reset: true });
		for (let i = 1; i <= 3 * cap; i++) {
			const dt = ((i % 7) + 1) / 100;
			times.push(times[i - 1] + dt);
			const width = i % 3 === 0 ? cap : ((i % 99) + 1) / (tickBased ? 1 : 10);
			let past = i - 1;
			if (tickBased) past = Math.max(0, i - width);
			else while (past > Math.max(0, i - cap) && times[past] > times[i] - width + 1e-9) past--;
			assert.equal(run(delta, i, { tickBased, window: width }, dt), i - past);
		}
	}

	const delay = block("DelayBlock");
	const emitted = [];
	delay.output.result.set = (_, value) => emitted.push(value);
	function enqueue(value, duration, tickBased = false, waitDelay = false) {
		delay.change({ value, valueType: "number", valueChanged: true, duration, tickBased, waitDelay });
	}
	enqueue(0, NaN);
	enqueue(1, 1, true);
	enqueue(2, 0.25);
	enqueue(3, 0.5);
	enqueue(4, 0.25);
	enqueue(5, 0, false, true);
	delay.tick({ dt: 0.25 });
	assert.deepEqual(emitted, [2, 4]);
	assert.equal(delay.getWaits().length, 2);
	delay.tick({ dt: 0.25 });
	assert.deepEqual(emitted, [2, 4, 1, 3]);
	assert.equal(delay.getWaits().length, 0);
	const impulse = block("ImpulseExtenderBlock");
	function pulse(input, length, tickBased = true, dt = 0.1) {
		impulse.inputs = { input, length, tickBased };
		impulse.tick({ dt });
		return impulse.result.value;
	}
	assert.equal(pulse(true, 1), true);
	assert.equal(pulse(false, 1), false);
	assert.equal(pulse(true, 2), true);
	assert.equal(pulse(false, 2), true);
	assert.equal(pulse(false, 2), false);
	assert.equal(pulse(true, 0.3, false), true);
	assert.equal(pulse(false, 0.3, false, 0.2), true);
	assert.equal(pulse(false, 0.3, false, 0.1), false);
	assert.equal(pulse(true, 10, false), true);
	impulse.disable();
	assert.equal(pulse(false, 10, false), false);

	const extender = block("ValueExtenderBlock");
	function extend(value, duration, tickBased = true, dt = 0.1) {
		extender.tick({ dt });
		if (value !== undefined)
			extender.change({ value, valueType: "number", valueChanged: true, duration, tickBased });
		return extender.result?.value;
	}
	assert.equal(extend(1, 2), 1);
	assert.equal(extend(2, 2), 1);
	assert.equal(extend(3, 1), 3);
	assert.equal(extend(), undefined);
	assert.equal(extend(4, 0.1, false), 4);
	assert.equal(extend(), undefined);
	assert.equal(extend(5, Infinity), undefined);
	assert.equal(extend(6, 10), 6);
	extender.disable();
	assert.equal(extend(), undefined);
	console.log("Filter, Delta, Delay, and both Extenders passed timing, type, reset, history, and queue checks.");
};
