const fs = require("fs"),
	vm = require("vm"),
	ts = require("typescript"),
	assert = require("node:assert/strict");
function load(file, modules = {}, globals = {}) {
	const context = {
		exports: {},
		require: (n) => {
			if (!(n in modules)) throw Error(n);
			return modules[n];
		},
		...globals,
	};
	const prelude =
		"Array.prototype.remove=function(i){return this.splice(i,1)[0]}; Array.prototype.clear=function(){this.length=0}; Object.defineProperty(Set.prototype,'length',{get(){return this.size}}); Object.defineProperty(Map.prototype,'length',{get(){return this.size}});";
	vm.runInNewContext(
		prelude +
			ts.transpileModule(fs.readFileSync(file, "utf8").replaceAll(".size()", ".length"), {
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2020,
					experimentalDecorators: true,
				},
			}).outputText,
		context,
	);
	return context.exports;
}
const math = {
	abs: Math.abs,
	max: Math.max,
	min: Math.min,
	exp: Math.exp,
	ceil: Math.ceil,
	huge: Infinity,
	clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
};
class Vec {
	constructor(X = 0, Y = 0, Z = 0) {
		Object.assign(this, { X, Y, Z });
	}
	add(v) {
		return new Vec(this.X + v.X, this.Y + v.Y, this.Z + v.Z);
	}
	sub(v) {
		return new Vec(this.X - v.X, this.Y - v.Y, this.Z - v.Z);
	}
	mul(n) {
		return new Vec(this.X * n, this.Y * n, this.Z * n);
	}
	Dot(v) {
		return this.X * v.X + this.Y * v.Y + this.Z * v.Z;
	}
	get Magnitude() {
		return Math.sqrt(this.Dot(this));
	}
}
Vec.zero = new Vec();
const { Matrix3 } = load("src/shared/blockLogic/Matrix3.ts", {}, { math, Vector3: Vec });
const matrix = Matrix3.rows(new Vec(2, 1, 0), new Vec(0, 3, 1), new Vec(1, 0, 4));
const inverse = Matrix3.inverse(matrix);
assert.ok(inverse);
const product = Matrix3.multiply(matrix, inverse);
for (const key of Matrix3.keys) assert.ok(Math.abs(product[key] - Matrix3.identity[key]) < 1e-10);
assert.equal(Matrix3.inverse(Matrix3.zero), undefined);
assert.equal(Matrix3.inverse(Matrix3.rows(new Vec(1, 2, 3), new Vec(2, 4, 6), new Vec(0, 1, 1))), undefined);
assert.ok(Matrix3.inverse(Matrix3.scale(Matrix3.identity, 1e-12)));
assert.deepEqual(Matrix3.transform(Matrix3.identity, new Vec(3, 4, 5)), new Vec(3, 4, 5));
const typeIs = (v, t) => (t === "table" ? v !== null && typeof v === "object" : typeof v === t);
const { Matrix3Text } = load(
	"src/shared/blockLogic/Matrix3Text.ts",
	{ "@rbxts/services": { HttpService: { JSONDecode: JSON.parse } }, "shared/blockLogic/Matrix3": { Matrix3 } },
	{
		math,
		tostring: String,
		typeIs,
		pcall: (fn) => {
			try {
				return [true, fn()];
			} catch {
				return [false];
			}
		},
	},
);
assert.deepEqual(
	JSON.parse(JSON.stringify(Matrix3Text.parse(Matrix3Text.format(matrix, true)))),
	JSON.parse(JSON.stringify(matrix)),
);
for (const text of [
	"[1,2,3]",
	"[[1,2],[3,4],[5,6]]",
	'[[1,2,3],[4,5,6],[7,8,"9"]]',
	"[[1e999,0,0],[0,1,0],[0,0,1]]",
	'os.execute("anything")',
])
	assert.equal(Matrix3Text.parse(text), undefined);
assert.equal(Matrix3Text.format(Matrix3.identity), "[[1, 0, 0], [0, 1, 0], [0, 0, 1]]");
console.log("Matrix arithmetic, inverse, readable formatting and strict nested-row parsing passed.");
const { NumericalFilter } = load("src/shared/blockLogic/NumericalFilter.ts", {}, { math });
const filter1 = new NumericalFilter(),
	filter2 = new NumericalFilter();
function sample(filter, input, dt, reset = false) {
	filter.beginSample(1, dt, reset);
	return { low: filter.component(input, 0, false), high: filter.component(input, 1, true) };
}
sample(filter1, 0, 0, true);
sample(filter2, 0, 0, true);
const once = sample(filter1, 10, 1);
let repeated;
for (let i = 0; i < 100; i++) repeated = sample(filter2, 10, 0.01);
assert.ok(Math.abs(once.low - repeated.low) < 1e-10);
assert.equal(once.low + once.high, 10);
assert.equal(sample(filter1, NaN, 0.1).low, once.low);
assert.equal(sample(filter1, Infinity, 0.1, true).low, 0);
assert.equal(sample(filter1, 5, 0.1).low, 5);
assert.equal(sample(filter1, 10, 0.1, true).high, 0);
sample(filter1, -Number.MAX_VALUE, 1, true);
assert.ok(Number.isFinite(sample(filter1, Number.MAX_VALUE, 1).low));
console.log("Filter timestep invariance and invalid-signal containment passed.");
class InstanceMock {
	constructor(kind) {
		this.kind = kind;
	}
	IsA(kind) {
		return kind === this.kind;
	}
	set Parent(v) {
		this.parent = v;
		v?.children?.push(this);
	}
	get Parent() {
		return this.parent;
	}
}
const root = {},
	marker = {
		children: [],
		IsA: (k) => k === "BasePart",
		FindFirstChild(name) {
			return this.children.find((c) => c.Name === name);
		},
	};
const { prepareWeaponMarkers } = load("src/shared/weaponProjectiles/WeaponMarkers.ts", {}, { Instance: InstanceMock });
const model = { PrimaryPart: root, FindFirstChild: () => ({ GetDescendants: () => [marker] }) };
prepareWeaponMarkers(model, false);
prepareWeaponMarkers(model, false);
assert.equal(marker.children.length, 1);
assert.equal(marker.children[0].Part0, root);
assert.equal(marker.children[0].Part1, marker);
assert.equal(marker.children[0].Enabled, true);
assert.equal(marker.Anchored, false);
assert.equal(marker.CanCollide, false);
assert.equal(marker.Transparency, 1);
console.log("Weapon marker welds are attached, nonphysical and idempotent.");
const events = new Map(),
	spawned = [],
	ended = [],
	damage = [];
let now = 10,
	admin = true,
	valid = true,
	hit;
const heartbeat = {},
	fire = {},
	Players = { PlayerRemoving: {} };
const player = { Parent: Players };
class HostedService {
	constructor() {
		this.event = { subscribe: (signal, fn) => events.set(signal, fn) };
	}
}
const profiles = {
	mgloader: {
		interval: 0.2,
		damage: 18,
		speed: 1000,
		lifetime: 1,
		magazine: 2,
		reload: 1,
		blast: 0,
		laser: false,
		gravity: 0,
	},
	laseremitter: {
		interval: 0.1,
		damage: 5,
		speed: 0,
		lifetime: 0.1,
		magazine: 2,
		reload: 1,
		blast: 0,
		laser: true,
		gravity: 0,
	},
};
const protocol = {
	fire: { invoked: fire },
	spawn: { send: (_, data) => spawned.push(data) },
	hit: { send: (_, data) => ended.push(data) },
};
const modules = {};
function makeCore(id) {
	const attrs = {},
		frame = {
			Position: Vec.zero,
			RightVector: new Vec(1, 0, 0),
			mul() {
				return this;
			},
		};
	const core = {
		Parent: {},
		PrimaryPart: { Anchored: false, AssemblyLinearVelocity: Vec.zero },
		Destroying: { Once() {} },
		GetAttribute: (k) => attrs[k],
		SetAttribute: (k, v) => (attrs[k] = v),
		GetPivot: () => frame,
	};
	core.PrimaryPart.data = { id, uuid: id };
	const module = { instance: core };
	module.parentCollection = {
		calculatedOutputs: [
			{ source: module, module, outputs: [{ markerInstance: {}, localFrame: {} }], modifier: {} },
		],
	};
	modules[id] = module;
	return core;
}
const core = makeCore("mgloader");
const { WeaponController } = load(
	"src/server/network/WeaponController.ts",
	{
		"@rbxts/services": {
			Players,
			RunService: { Heartbeat: heartbeat },
			Workspace: { Gravity: 0, GetServerTimeNow: () => now, Raycast: () => hit },
		},
		"engine/shared/di/HostedService": { HostedService },
		"engine/shared/PlayerRank": { PlayerRank: { isAdmin: () => admin } },
		"server/blocks/ServerBlockLogic": { ServerBlockLogic: { staticIsValidBlock: () => valid } },
		"server/network/CombatDamage": { CombatDamage: { apply: (_, amount) => damage.push(amount), blast() {} } },
		"shared/building/BlockManager": { BlockManager: { getBlockDataByPart: (p) => p.data } },
		"shared/weaponProjectiles/WeaponModuleSystem": { WeaponModule: { allModules: modules } },
		"shared/weaponProjectiles/WeaponProtocol": { WeaponProtocol: protocol, weaponProfiles: profiles },
	},
	{ math, Vector3: Vec, RaycastParams: class {}, injectable: (c) => c, inject: () => {} },
);
new WeaponController({ getPlayerMode: () => "ride" }, { flush() {} });
const shoot = () => events.get(fire)(player, { core, color: {}, reload: false, baseDamage: 999999 });
admin = false;
shoot();
assert.equal(spawned.length, 0);
admin = true;
valid = false;
shoot();
assert.equal(spawned.length, 0);
valid = true;
shoot();
assert.equal(spawned.length, 1);
shoot();
assert.equal(spawned.length, 1);
assert.equal(core.GetAttribute("WeaponAmmo"), 1);
hit = { Instance: {}, Position: new Vec(-50, 0, 0) };
events.get(heartbeat)(0.1);
events.get(heartbeat)(0.1);
assert.deepEqual(damage, [18]);
assert.equal(ended.length, 1);
now = 10.25;
hit = undefined;
shoot();
assert.equal(core.GetAttribute("WeaponAmmo"), 0);
assert.equal(core.GetAttribute("WeaponReloadAt"), 11.25);
now = 10.5;
shoot();
assert.equal(spawned.length, 2);
now = 11.3;
events.get(heartbeat)(2);
assert.equal(core.GetAttribute("WeaponAmmo"), 2);
assert.equal(ended.length, 2);
const laser = makeCore("laseremitter");
hit = { Instance: {}, Position: new Vec(-3000, 0, 0) };
events.get(fire)(player, { core: laser, color: {}, reload: false });
assert.equal(spawned.at(-1).endpoint.X, -3000);
assert.equal(damage.at(-1), 5);
console.log(
	"Server weapon developer/ownership gates, cooldown, ammo/reload, single swept hit, expiry and laser hit passed.",
);

const memoryAst = ts.createSourceFile(
	"memory.ts",
	fs.readFileSync("src/shared/blocks/blocks/LogicMemoryBlock.ts", "utf8"),
	ts.ScriptTarget.Latest,
	true,
);
const memoryNode = memoryAst.statements.find((s) => ts.isClassDeclaration(s) && s.name.text === "Logic");
class MemoryStub {
	constructor() {
		this.inputs = { defaultValue: 10, defaultValueType: "number", reset: false, set: false };
		this.hooks = [];
		this.output = {
			result: {
				set: (type, value) => {
					this.result = { type, value };
				},
			},
		};
	}
	initializeInputCache(k) {
		return { tryGet: () => this.inputs[k] };
	}
	onk(keys, fn) {
		this.hooks.push({ keys, fn });
	}
	tick() {
		for (const h of this.hooks) if (h.keys.every((k) => k in this.inputs)) h.fn(this.inputs);
	}
}
const memoryContext = { BlockLogic: MemoryStub, definition: {} };
vm.runInNewContext(
	ts.transpileModule(
		ts.createPrinter().printNode(ts.EmitHint.Unspecified, memoryNode, memoryAst) + ";globalThis.Memory=Logic;",
		{ compilerOptions: { target: ts.ScriptTarget.ES2020 } },
	).outputText,
	memoryContext,
);
const memory = new memoryContext.Memory({});
memory.tick();
assert.equal(memory.result.value, 10);
Object.assign(memory.inputs, { set: true, value: 20, valueType: "number" });
memory.tick();
assert.equal(memory.result.value, 20);
Object.assign(memory.inputs, { set: false, defaultValue: 30 });
memory.tick();
assert.equal(memory.result.value, 20);
Object.assign(memory.inputs, { reset: true, set: true });
memory.tick();
assert.equal(memory.result.value, 30);
Object.assign(memory.inputs, { reset: false, set: false });
memory.tick();
assert.equal(memory.result.value, 30);
console.log("Memory initializes without Value, preserves its stored value and gives Reset precedence.");

// Exercise the actual assembly service, including the folder replacement that
// happens on plot claim. Do not pre-populate its registry or calculated outputs.
class TestSignal {
	listeners = new Set();
	Connect(fn) {
		this.listeners.add(fn);
		return { Disconnect: () => this.listeners.delete(fn) };
	}
	Fire(...args) {
		for (const fn of [...this.listeners]) fn(...args);
	}
}
class AssemblyHost {
	constructor() {
		this.event = { subscribe: (signal, fn) => signal.Connect(fn) };
		this.enableCallbacks = [];
	}
	onEnable(fn) {
		this.enableCallbacks.push(fn);
	}
	onDestroy(fn) {
		this.dispose = fn;
	}
}
const assemblyFrame = {
	Position: Vec.zero,
	RightVector: new Vec(1, 0, 0),
	UpVector: new Vec(0, 1, 0),
	ToObjectSpace(frame) {
		return frame;
	},
	mul(frame) {
		return frame;
	},
};
function testFolder(name = "Blocks") {
	return {
		Name: name,
		children: [],
		ChildAdded: new TestSignal(),
		ChildRemoved: new TestSignal(),
		IsA: (t) => t === "Folder",
		GetChildren() {
			return this.children;
		},
		add(child) {
			child.Parent = this;
			this.children.push(child);
			this.ChildAdded.Fire(child);
		},
		remove(child) {
			this.children.splice(this.children.indexOf(child), 1);
			child.Parent = undefined;
			this.ChildRemoved.Fire(child);
		},
	};
}
function testWeapon(id, uuid = id, markers = ["output1"]) {
	const props = new Map(),
		attrs = new Map();
	const signal = (map, key) => {
		if (!map.has(key)) map.set(key, new TestSignal());
		return map.get(key);
	};
	const model = {
		Name: uuid,
		IsA: (t) => t === "Model",
		GetAttribute: () => undefined,
		GetAttributeChangedSignal: (k) => signal(attrs, k),
		GetPivot: () => assemblyFrame,
	};
	model.PrimaryPart = { Anchored: true, GetPropertyChangedSignal: (k) => signal(props, k), model };
	const markerParts = markers.map((Name) => ({
		Name,
		IsA: (t) => t === "BasePart",
		CFrame: assemblyFrame,
		Position: Vec.zero,
		GetPivot: () => assemblyFrame,
	}));
	model.FindFirstChild = (n) => (n === "moduleMarkers" ? { GetChildren: () => markerParts } : undefined);
	model.data = { id, uuid, instance: model };
	model.markers = markerParts;
	return model;
}
const plot = testFolder("Plot"),
	assemblyHeartbeat = new TestSignal(),
	touches = new Map();
const config = {
	mgloader: {
		id: "mgloader",
		weaponConfig: {
			type: "CORE",
			modifier: {},
			markers: { output1: { emitsProjectiles: true, allowedBlockIds: ["barrel"] } },
		},
	},
	barrel: {
		id: "barrel",
		weaponConfig: {
			type: "PROCESSOR",
			modifier: {},
			markers: { output1: { emitsProjectiles: true, allowedBlockIds: ["barrel"] } },
		},
	},
};
const { WeaponModule, WeaponModuleSystem } = load(
	"src/shared/weaponProjectiles/WeaponModuleSystem.ts",
	{
		"@rbxts/services": {
			RunService: { IsServer: () => true, Heartbeat: assemblyHeartbeat },
			Workspace: {
				GetPartsInPart: (marker, params) => {
					return (touches.get(marker) ?? []).filter((p) =>
						params.FilterDescendantsInstances.includes(p.model),
					);
				},
			},
		},
		"engine/shared/di/HostedService": { HostedService: AssemblyHost },
		"shared/building/BlockManager": {
			BlockManager: { getBlockDataByBlockModel: (m) => m.data, getBlockDataByPart: (p) => p.model.data },
		},
		"shared/weaponProjectiles/WeaponMarkers": { prepareWeaponMarkers() {} },
	},
	{
		pairs: (v) => (typeof v.entries === "function" ? v.entries() : Object.entries(v)),
		math: { ...math, cos: Math.cos, rad: (x) => (x * Math.PI) / 180 },
		os: { clock: () => now },
		OverlapParams: class {},
		Enum: { RaycastFilterType: { Include: 1 } },
		injectable: (c) => c,
		inject: () => {},
	},
);
const assemblyService = new WeaponModuleSystem({ blocks: config }, { plots: [{ instance: plot }] });
assemblyService.enableCallbacks.forEach((fn) => fn());
const firstFolder = testFolder();
plot.add(firstFolder);
const firstGun = testWeapon("mgloader");
firstFolder.add(firstGun);
assemblyService.flush(firstFolder);
assert.equal(WeaponModule.allModules.mgloader.instance, firstGun);
assert.equal(WeaponModule.allModules.mgloader.parentCollection.calculatedOutputs.length, 1);
const barrel = testWeapon("barrel");
firstFolder.add(barrel);
touches.set(firstGun.markers[0], [barrel.PrimaryPart]);
assemblyService.flush(firstFolder);
assert.equal(WeaponModule.allModules.mgloader.parentCollection.calculatedOutputs[0].module.instance, barrel);
assert.equal(WeaponModule.allModules.mgloader.parentCollection.calculatedOutputs[0].source.instance, firstGun);
firstFolder.remove(barrel);
assemblyService.flush(firstFolder);
assert.equal(WeaponModule.allModules.barrel, undefined);
assert.equal(WeaponModule.allModules.mgloader.parentCollection.calculatedOutputs[0].module.instance, firstGun);
// Reload a build with the same saved UUID in a new model and folder.
plot.remove(firstFolder);
assert.equal(WeaponModule.allModules.mgloader, undefined);
assert.equal(firstFolder.ChildAdded.listeners.size, 0);
const replacement = testFolder(),
	secondGun = testWeapon("mgloader");
replacement.add(secondGun);
plot.add(replacement);
assemblyService.flush(replacement);
assert.equal(WeaponModule.allModules.mgloader.instance, secondGun);
// Send a real firing request through the registry built above, rather than a
// hand-written muzzle list. This joins the lifecycle and server firing tests.
secondGun.PrimaryPart.Anchored = false;
secondGun.PrimaryPart.AssemblyLinearVelocity = Vec.zero;
secondGun.Destroying = { Once() {} };
secondGun.SetAttribute = () => {};
const { WeaponController: IntegratedController } = load(
	"src/server/network/WeaponController.ts",
	{
		"@rbxts/services": {
			Players,
			RunService: { Heartbeat: heartbeat },
			Workspace: { Gravity: 0, GetServerTimeNow: () => now, Raycast: () => undefined },
		},
		"engine/shared/di/HostedService": { HostedService },
		"engine/shared/PlayerRank": { PlayerRank: { isAdmin: () => true } },
		"server/blocks/ServerBlockLogic": { ServerBlockLogic: { staticIsValidBlock: () => true } },
		"server/network/CombatDamage": { CombatDamage: { apply() {}, blast() {} } },
		"shared/building/BlockManager": { BlockManager: { getBlockDataByPart: (part) => part.model.data } },
		"shared/weaponProjectiles/WeaponModuleSystem": { WeaponModule },
		"shared/weaponProjectiles/WeaponProtocol": { WeaponProtocol: protocol, weaponProfiles: profiles },
	},
	{ math, Vector3: Vec, RaycastParams: class {}, injectable: (c) => c, inject: () => {} },
);
new IntegratedController({ getPlayerMode: () => "ride" }, assemblyService);
const beforeIntegratedShot = spawned.length;
events.get(fire)(player, { core: secondGun, color: {}, reload: false });
assert.equal(spawned.length, beforeIntegratedShot + 1);
// Old model removals must never erase a replacement sharing its saved UUID.
firstFolder.remove(firstGun);
assert.equal(WeaponModule.allModules.mgloader.instance, secondGun);
assemblyService.dispose();
assert.equal(WeaponModule.allModules.mgloader, undefined);
console.log("Actual weapon assembly: late plots, attached barrels, removal, same-UUID reload and cleanup passed.");

// Actual client input logic: retry early requests, respect server cooldown, and
// treat Reload as an edge instead of swallowing every shot while it stays high.
const clientRequests = [],
	clientAttrs = { id: "mgloader" };
class WeaponLogicStub {
	constructor(_, block) {
		this.instance = block.instance;
		this.output = Object.fromEntries(["ready", "ammo", "reloading"].map((k) => [k, { set() {} }]));
	}
	onAlwaysInputs(fn) {
		this.tick = fn;
	}
}
const { ModularWeaponLogic } = load("src/shared/weaponProjectiles/ModularWeaponLogic.ts", {
	"@rbxts/services": { Workspace: { GetServerTimeNow: () => now } },
	"shared/blockLogic/BlockLogic": { InstanceBlockLogic: WeaponLogicStub },
	"shared/blocks/BlockConfigDefinitions": { BlockConfigDefinitions: { bool: {} } },
	"shared/Colors": { Colors: { pink: {} } },
	"shared/weaponProjectiles/WeaponProtocol": {
		WeaponProtocol: { fire: { send: (r) => clientRequests.push(r) } },
		weaponProfiles: profiles,
	},
});
const clientGun = new ModularWeaponLogic({ instance: { GetAttribute: (k) => clientAttrs[k] } });
const input = { fireTrigger: true, projectileColor: {}, reload: false };
now = 20;
clientGun.tick(input);
assert.equal(clientRequests.length, 1);
now = 20.05;
clientGun.tick(input);
assert.equal(clientRequests.length, 1);
now = 20.11;
clientGun.tick(input);
assert.equal(clientRequests.length, 2);
clientAttrs.WeaponReadyAt = 21;
now = 20.3;
clientGun.tick(input);
assert.equal(clientRequests.length, 2);
now = 21.01;
clientGun.tick({ ...input, reload: true });
assert.equal(clientRequests.at(-1).reload, true);
now = 21.12;
clientGun.tick({ ...input, reload: true });
assert.equal(clientRequests.at(-1).reload, false);
console.log("Actual weapon client: bounded retries, acknowledged cooldown and held Reload passed.");

// Delayed laser packets still get a full visible lifetime after receipt.
Vec.prototype.div = function (n) {
	return this.mul(1 / n);
};
const visuals = [],
	effectEvents = new Map(),
	renderSignal = {},
	spawnSignal = {},
	hitSignal = {};
class EffectHost {
	constructor() {
		this.event = { subscribe: (signal, fn) => effectEvents.set(signal, fn) };
	}
	onDestroy(fn) {
		this.dispose = fn;
	}
}
class VisualPart {
	constructor(kind) {
		this.kind = kind;
		visuals.push(this);
	}
	Destroy() {
		this.destroyed = true;
	}
}
const { WeaponEffectsController } = load(
	"src/client/controller/WeaponEffectsController.ts",
	{
		"@rbxts/services": { RunService: { PreRender: renderSignal }, Workspace: { GetServerTimeNow: () => now } },
		"engine/shared/di/HostedService": { HostedService: EffectHost },
		"shared/weaponProjectiles/WeaponProtocol": {
			WeaponProtocol: { spawn: { invoked: spawnSignal }, hit: { invoked: hitSignal } },
		},
	},
	{
		Instance: VisualPart,
		Vector3: Vec,
		CFrame: { lookAt: () => ({}) },
		Enum: { Material: { Neon: 1 } },
		math,
		os: { clock: () => now },
		injectable: (c) => c,
	},
);
new WeaponEffectsController();
now = 30;
effectEvents.get(spawnSignal)({
	id: 91,
	position: Vec.zero,
	endpoint: new Vec(0, 0, 5000),
	color: {},
	time: 29,
	lifetime: 0.1,
});
effectEvents.get(renderSignal)();
const segments = visuals.filter((p) => p.kind === "Part");
assert.equal(segments.length, 3);
assert.ok(segments.every((p) => p.Parent && p.Anchored && !p.CanCollide && p.Size.Z <= 2000));
now = 30.11;
effectEvents.get(renderSignal)();
assert.ok(segments.every((p) => !p.Parent));
console.log("Laser visuals survive delayed delivery, stay anchored, segment long beams and expire cleanly.");

const weaponBlockModules = {
	"shared/blockLogic/BlockLogic": { InstanceBlockLogic: class {} },
	"shared/blocks/BlockCreation": { BlockCreation: { defaults: {} } },
};
const { MachineGunBarrels } = load(
	"src/shared/blocks/blocks/Weaponry/Machinegun/MachineGunBarrels.ts",
	weaponBlockModules,
);
for (const size of ["heavy", "medium", "light"]) {
	const config = MachineGunBarrels.find((b) => b.id === size + "mgbarrel").weaponConfig;
	assert.ok(config.markers.output1.allowedBlockIds.includes(size + "mgbarrel"));
	assert.ok(config.markers.output1.allowedBlockIds.includes(size + "muzzlebrake"));
	assert.equal(config.modifier.speedModifier.isRelative, true);
}
console.log("Real machine gun definitions connect matching barrel/muzzle sizes and use relative speed upgrades.");
