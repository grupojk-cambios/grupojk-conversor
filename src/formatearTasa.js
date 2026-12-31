import { formatearMonto } from './constants'

/**
 * Formatea una tasa para la pizarra: SIEMPRE 2 decimales.
 * El redondeo es el normal (3er decimal >= 5 sube, si no baja): 10,319 -> 10,32 | 3,283 -> 3,28.
 * Unica excepcion: una tasa tan chica que con 2 decimales quedaria en "0,00" (pasa en cruces
 * entre monedas muy distintas); ahi se deja el formato automatico para no mostrar un cero.
 */
export const formatearTasa = (valor) => {
  if (!valor || isNaN(valor) || valor <= 0) return 'N/A'
  if (Math.abs(valor) < 0.005) return formatearMonto(valor)
  return formatearMonto(valor, null, 2)
}
