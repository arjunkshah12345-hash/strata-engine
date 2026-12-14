export type BodySettings={mode:'static'|'dynamic'|'none',mass:number,bounce:number,friction:number}
export const defaultBody:BodySettings={mode:'static',mass:2,bounce:.15,friction:.65}
export function validBody(body:BodySettings){
  return !!body && ['static','dynamic','none'].includes(body.mode) && Number.isFinite(body.mass) && body.mass>=.1 && body.mass<=100 &&
    [body.bounce,body.friction].every(value=>Number.isFinite(value)&&value>=0&&value<=1)
}
