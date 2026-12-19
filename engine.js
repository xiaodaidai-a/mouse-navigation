importScripts('vendor/pyodide.js');
async function start() {
  const [py, files] = await Promise.all([
    loadPyodide({indexURL:new URL('vendor/',self.location.href).href}),
    fetch('engine.json').then(r => r.json())
  ]);
  for (const dir of ['core','mazes']) py.FS.mkdir(dir);
  for (const [name, data] of Object.entries(files)) py.FS.writeFile(name,data);
  const dispatch = py.runPython('from routes import dispatch\ndispatch');
  postMessage({ready:true});
  return dispatch;
}
const ready = start().catch(e => { postMessage({failure:String(e)}); });
self.onmessage = async ({data:{id,path,body}}) => {
  const dispatch = await ready;
  if (!dispatch) return;
  try {
    postMessage({id,result:JSON.parse(dispatch(JSON.stringify([path,body])))});
  } catch (e) { postMessage({id,error:String(e)}); }
};
