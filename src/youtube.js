let api;
export function youtube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!api)
    api = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(failed, 15000);
      function failed() {
        clearTimeout(timeout);
        api = null;
        script.remove();
        reject(new Error("YouTube indisponível"));
      }
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve(window.YT);
      };
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = failed;
      document.head.append(script);
    });
  return api;
}
