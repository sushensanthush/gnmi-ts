export class GnmiError extends Error {
  public constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "GnmiError";
  }
}

export class GnmiPathError extends GnmiError {
  public readonly path: string;

  public constructor(path: string, message: string) {
    super(`Invalid gNMI path "${path}": ${message}`);
    this.name = "GnmiPathError";
    this.path = path;
  }
}

export class GnmiConnectionError extends GnmiError {
  public constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "GnmiConnectionError";
  }
}
