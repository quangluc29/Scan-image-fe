export const STATUS = Object.freeze({
  EMPTY: "EMPTY",
  IMAGE_SELECTED: "IMAGE_SELECTED",
  PROCESSING: "PROCESSING",
  SUCCESS: "SUCCESS",
  ERROR: "ERROR"
});

const initialState = Object.freeze({
  status: STATUS.EMPTY,
  selectedFile: null,
  previewUrl: null,
  imageInfo: null,
  result: null,
  error: null
});

let state = { ...initialState };
const listeners = new Set();

function notify(nextState, previousState) {
  for (const listener of listeners) {
    try {
      listener(nextState, previousState);
    } catch (error) {
      console.error("AppStore listener failed:", error);
    }
  }
}

export const appStore = {
  getState() {
    return state;
  },

  setState(patch) {
    if (!patch || typeof patch !== "object") {
      return state;
    }

    const previousState = state;
    state = { ...state, ...patch };
    notify(state, previousState);

    return state;
  },

  subscribe(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("Listener phải là một hàm.");
    }

    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  reset() {
    this.setState({ ...initialState });
  },

  hasImage() {
    return state.selectedFile instanceof File;
  }
};
