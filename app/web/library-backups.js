// Pocket Master reports library slot names. Keep the original file locally
// after the pedal confirms the upload.
function withBackups(mode, operation) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('pocket-master-library-backups',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('files');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const transaction=db.transaction('files',mode);
      const request=operation(transaction.objectStore('files'));
      transaction.oncomplete=()=>{db.close();resolve(request.result)};
      transaction.onabort=()=>{db.close();reject(transaction.error)};
    };
  });
}

export const storeBackup=(key,file)=>withBackups('readwrite',store=>store.put(file,key));
export const readBackup=key=>withBackups('readonly',store=>store.get(key));
