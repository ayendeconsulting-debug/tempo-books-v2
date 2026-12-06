import { randomUUID } from 'crypto';

/**
 * Minimal in-memory stand-in for a TypeORM Repository, enough for unit
 * tests of services that use findOne / find / count / update / save / create.
 * `where` supports plain equality and TypeORM In() / LessThan() / Not(IsNull()).
 */
export class FakeRepo<T extends { id?: string }> {
  rows: T[] = [];

  constructor(rows: Partial<T>[] = []) {
    this.rows = rows.map((r) => ({ id: randomUUID(), ...r }) as T);
  }

  private matches(row: any, where: any): boolean {
    if (!where) return true;
    return Object.entries(where).every(([k, v]: [string, any]) => {
      const val = row[k];
      if (v && typeof v === 'object' && '_type' in v) {
        switch (v._type) {
          case 'in': return (v._value as any[]).includes(val);
          case 'lessThan': return val != null && val < v._value;
          case 'isNull': return val == null;
          case 'not': return !this.matches({ x: val }, { x: v._value });
          default: throw new Error('FakeRepo: unsupported operator ' + v._type);
        }
      }
      return val === v;
    });
  }

  async findOne(opts: { where: any }): Promise<T | null> {
    return this.rows.find((r) => this.matches(r, opts.where)) ?? null;
  }

  async find(opts: { where?: any } = {}): Promise<T[]> {
    return this.rows.filter((r) => this.matches(r, opts.where));
  }

  async count(opts: { where?: any } = {}): Promise<number> {
    return (await this.find(opts)).length;
  }

  async update(id: string, patch: Partial<T>): Promise<void> {
    const row = this.rows.find((r) => r.id === id);
    if (row) Object.assign(row, patch);
  }

  create(data: Partial<T>): T {
    return { ...data } as T;
  }

  async save(row: T): Promise<T> {
    if (!row.id) {
      row.id = randomUUID();
      (row as any).created_at = (row as any).created_at ?? new Date();
    }
    const i = this.rows.findIndex((r) => r.id === row.id);
    if (i >= 0) this.rows[i] = row;
    else this.rows.push(row);
    return row;
  }

  async query(): Promise<any[]> {
    return [];
  }
}
