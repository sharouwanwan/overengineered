export const MAX_DELTA_SAMPLES = 1024;

/** Previous samples in a ring. Only seconds-based windows need timestamps. */
export class DeltaHistory<T> {
	private readonly values: T[] = [];
	private readonly times: number[] = [];
	private next = 0;
	private count = 0;
	private elapsed = 0;

	constructor(first: T) {
		this.push(first);
	}

	private push(value: T) {
		this.values[this.next] = value;
		this.next = (this.next + 1) % MAX_DELTA_SAMPLES;
		if (this.count < MAX_DELTA_SAMPLES) this.count++;
	}

	sample(value: T, window: number, tickBased: boolean, dt: number): T {
		let index: number;
		if (tickBased) {
			const back = math.clamp(math.floor(window), 1, this.count);
			index = (this.next + MAX_DELTA_SAMPLES - back) % MAX_DELTA_SAMPLES;
		} else {
			if (this.count === 1) this.times[0] = 0;
			this.elapsed += dt;
			const oldest = (this.next + MAX_DELTA_SAMPLES - this.count) % MAX_DELTA_SAMPLES;
			// Find the newest sample at or before the cutoff, falling back to the oldest.
			// A small tolerance keeps exact boundaries stable under accumulated rounding.
			const cutoff = this.elapsed - window + 1e-9;
			let low = 0;
			let high = this.count - 1;
			while (low < high) {
				const mid = math.floor((low + high + 1) / 2);
				if (this.times[(oldest + mid) % MAX_DELTA_SAMPLES] <= cutoff) low = mid;
				else high = mid - 1;
			}
			index = (oldest + low) % MAX_DELTA_SAMPLES;
			this.times[this.next] = this.elapsed;
		}
		const past = this.values[index];
		this.push(value);
		return past;
	}
}
