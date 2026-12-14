const span = document.querySelectorAll('.view-pass');

document.addEventListener('DOMContentLoaded',()=>{
    setupPasswordToggle()
})

//Funcion de ver constraseña
const setupPasswordToggle = ()=>{
    span.forEach(element=> {
        element.addEventListener('click',()=>{
            const field = element.closest('.form-field');
            const input = field.querySelector('.form-input');
            const icon = field.querySelector('i');

            if(input){
                if(input.type==='password'){
                    input.type ='text';
                    icon.classList.remove("fa-eye");
                    icon.classList.add("fa-eye-slash");
                }else{
                    input.type='password';
                    icon.classList.remove("fa-eye-slash");
                    icon.classList.add("fa-eye");
                }
            }
        });
    });
}
