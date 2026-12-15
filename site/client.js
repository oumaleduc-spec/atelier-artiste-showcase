function bindSite(root) {
  root.querySelector("[data-skip]")?.addEventListener("click",event=>{
    event.preventDefault();
    root.querySelector("#site-main").focus();
  });
  const box = root.querySelector(".lightbox");
  if (!box) return;
  const slides = [...box.querySelectorAll("[data-slide]")];
  let active = 0;
  let trigger;
  function show(index) {
    active = (index + slides.length) % slides.length;
    slides.forEach((slide,i)=>slide.hidden=i!==active);
    box.querySelector("[data-counter]").textContent = (active+1)+" / "+slides.length;
  }
  root.querySelectorAll("[data-photo]").forEach(button=>button.addEventListener("click",()=>{
    trigger = button;
    show(Number(button.dataset.photo));
    box.showModal();
    box.querySelector("[data-close]").focus();
  }));
  box.querySelector("[data-close]").addEventListener("click",()=>box.close());
  box.querySelector("[data-prev]").addEventListener("click",()=>show(active-1));
  box.querySelector("[data-next]").addEventListener("click",()=>show(active+1));
  box.addEventListener("click",event=>{ if(event.target===box) box.close(); });
  box.addEventListener("keydown",event=>{
    if (event.key==="ArrowLeft") { event.preventDefault(); show(active-1); }
    if (event.key==="ArrowRight") { event.preventDefault(); show(active+1); }
  });
  box.addEventListener("close",()=>trigger?.focus());
}
