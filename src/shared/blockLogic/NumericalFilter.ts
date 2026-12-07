export class NumericalFilter {
	private readonly low: number[] = [];
	private weight = 0;
	private lastDt = -1;
	private lastConstant = -1;

	// Every component uses the same weight. Tick-based filters can also reuse it across ticks.
	beginSample(timeConstant: number, dt: number, reset: boolean) {
		if (reset) this.low.clear();
		if (dt === this.lastDt && timeConstant === this.lastConstant) return;
		this.lastConstant = timeConstant;
		this.lastDt = dt;
		this.weight =
			timeConstant <= 0 ? 1 : dt > 0 && dt < math.huge && timeConstant > 0 ? 1 - math.exp(-dt / timeConstant) : 0;
	}

	component(input: number, index: number, highPass: boolean): number {
		const previous = this.low[index];
		if (!(math.abs(input) < math.huge)) return highPass ? 0 : (previous ?? 0);
		let filtered = input;
		if (previous !== undefined && this.weight < 1) {
			const change = input - previous;
			// Opposite large finite inputs can overflow their difference.
			filtered =
				math.abs(change) < math.huge
					? previous + this.weight * change
					: (1 - this.weight) * previous + this.weight * input;
		}
		this.low[index] = filtered;
		if (!highPass) return filtered;
		const residual = input - filtered;
		return math.abs(residual) < math.huge ? residual : 0;
	}
}
