import './style.css'

document.body.textContent='Loading editor…'
try{
  await import('./editor')
}catch(error){
  document.body.textContent=error instanceof Error?error.message:'Editor failed to load'
}
