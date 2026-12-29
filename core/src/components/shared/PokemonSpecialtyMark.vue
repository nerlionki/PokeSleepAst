<script setup lang="ts">
import { computed } from 'vue'
import { gameText } from '../../ui/i18n'
import { PokemonSpecialty, SPECIALTY_LABELS, specialtyId } from '../../calc/pokemonCategories'

const props = defineProps<{ specialty?: string | PokemonSpecialty | null; showLabel?: boolean; selected?: boolean }>()
const id = computed(() => specialtyId(props.specialty))
const label = computed(() => id.value !== undefined && SPECIALTY_LABELS[id.value] ? gameText(SPECIALTY_LABELS[id.value]) : '？')
const kind = computed(() => id.value === undefined ? 'unknown' : ({
  [PokemonSpecialty.Berry]: 'berry',
  [PokemonSpecialty.Ingredient]: 'ingredient',
  [PokemonSpecialty.Skill]: 'skill',
  [PokemonSpecialty.All]: 'all',
} as const)[id.value] ?? 'unknown')
</script>
<template>
  <span class="pokemon-specialty-mark" :aria-label="label" :title="label">
    <span class="specialty-symbol" :class="[kind, { selected }]" aria-hidden="true">
      <span v-if="kind === 'unknown'">？</span>
    </span>
    <span v-if="showLabel" class="specialty-text">{{ label }}</span>
  </span>
</template>
<style scoped>
.pokemon-specialty-mark { display: inline-flex; align-items: center; gap: 4px; min-width: 0; color: var(--muted); font-size: var(--font-11); }
.specialty-symbol {
  display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; flex: none; border-radius: 50%;
  color: var(--muted); line-height: 1; font-size: 14px;
  background-position: center; background-size: 100% 100%; background-repeat: no-repeat;
}
/* Redrawn monochrome UI glyphs, based on the specialty selector at
   https://pks.raenonx.cc/zh/pokedex (generic/berry.png, ingredient.png,
   mainSkill.png, all3.png). Inline PNG keeps App and WeChat offline-capable. */
.specialty-symbol.berry { background-color: #22c55e; background-image: url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAMAAABg3Am1AAABlVBMVEVMaXEAADMPFycQGCYPGCYQGCcAAAAQGCcPFycQGCcRGCYAAAAAAD8PFycAAAAVFSoQGCgQGCYPGCYQGCcZGTMPFycPGCcPFyYQFyYPGCcQGCcQFycSGyQAJCQNGigQFSUPGCYQFyYRFyUPGCgPGCYQGCYQFyYQFyYPFycAKioQFyYPHx8QFycLFiwQGScNGigOFyYQGCUPGCcPFycQFycNGicPFycOGCYQFyYPFycPFiYPFycPGCcPFycQFyYQGCcRESIRGSYPFyYNFCkQFyYPGCYQGCcPFycRGSoSGCQXFy4PGCYPHi0QGCYQFycPGCYPGCYPFyYPFyYQFycOFigPGCYPGCYQFygQGCcOHCoUFCgQGCYOFSoLFyIPGSYSGCURGCYPFycPFycRFykPFycMGSYPFycQFycQFycPGSUOFyYQGCcPGiUQFyYPFycRFicQFycPFycPGCYPGSgPGCYAHx8QGCcRFigOFyUPGSgQFycQFyYQGCYPGCYPFycQGCccHBwPGiQSEiQPGCcOGCUPFyYQGCeNIc40AAAAhnRSTlMABdbfhv4C/feISQEE9gMMP/py3gq1U3bM8aqNHAcmL6btWFL0fWvuowbNEI4XWxNWXnOAryeBNfliZNXQdcu7DzuDJYuQieIeKguTEbrqsrF3Qq5FpeVsvBIZaiQWcClIlcMr4xRBz/hRV6kw7EAt78TTZrMI/Dk2Mk2YndLk6QkxDvCbpL32UWEAAAAJcEhZcwAACxMAAAsTAQCanBgAAAHCSURBVEiJ7ZRXWxNBFIa/hBRCGikmIYFAgACBiIoICCgqVYqCgoIVFEEF6QKKiiCe382zkLJ7ZkZy4cNVvqsp7zs7c3Z2gWIuL6Zxr3Hgd4sarrpeU2InokeT4c7s2NGvQ7ZCLs7uZ5SPeTulDR4HiMrl/OhjMibwHcBf8qVt8r3PMp6IfgRb//ivKTZ0U+SJfp5cVR443CszmoPqEuGVo140Dv4hAK/TpVywf5OB/YHo7RdnrffL3KiR8PfM2lLtZ+VOObQ3p4tbcoqxzFxkSet9/mg0pgX+li83GdWqWN5oENoEYUY3mygDsP5FLzzg/JyhMlaHE1jd0I0McOE5K0uTB1hz5/uDXLjCC7niAuqsue4bxrsquEBNNsCS65UxoVrgiSyAbSd7qEomhCSCtRZoKTlv3+VHuCMRqL4a2D9/PVNcyG9WH/NXIKk1SvmOMCQVyAF4NokohsKeQLt7QNxNiQ+C8FIu0JYL8Nt5TQHMKwRqAGyfRB5e4SPLpFH1uxCuRjZ+hfBEji+2OhUC3knw4YYqFQ7EhesXuWFS4wBCXXq6p+MtLsr9zEUjak4+RCHx1C1M9D2N1Y4URBfzP3MKtoR4U5CwD+MAAAAASUVORK5CYII="); }
.specialty-symbol.ingredient { background-color: #facc15; background-image: url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAMAAABg3Am1AAABfVBMVEVMaXEQGCcPFiUQGCYAAD8VFSoQFycPFyYQGCcAAAARESITEycQFyYQGCcRGSYOGCYPGCYZGTMSHCUOFSQPGCYPGCYPFyYOHCoQFygPGCYQFycQGCYPGCcNGigAKiocHBwQGSUQGCcRGiMQGCYQGCYPGSYOFSoPFyYQGCcPFyYQFyYPGCcPGCcRFyYAHx8QGCcPGCcPFyYOGSgRFykPFycAAAAPFycQFycQGCYPGSYQFygQFyYSEiQQGCkPGCYQFyYPGSgQGCcPFycPFiUQFicPGCYPGCYPGCYRGCYQFyYQFiYQGCcQFyYQFyYSGyQRFScQFycXFy4PFycSGCUPFycPGCcQFycQGCgPGSgRGCUPFycPFycSGCQQFyYPGiQQFicPFiYRGSoQFyYPGSUQFyYQFyYPFycPFycPFycQGCYRFygPFycRFicPFycAJCQQGCYPGCYLFiwPGCYRGCYPFyYPFyYPFyYMGCQOFyYQGScPGCYPFycRFigPGCcQGCc5h7DyAAAAfnRSTlMA/EToBAz49ZwCDw35/Tw1cQobI4ayQhJs5++68RMGCT17Hdv7UCSXquCLlKd4CIiHpEYrtwPWbr5wTIwOH4VrMv5BInqT5fJJrS7d7cwcOs8LxCmW0Zo/M0r34yrNMU5DHphRuaz25IB/LIItwQe/8xeQaXd2IRVXW8VAOfB5urupAAAACXBIWXMAAAsTAAALEwEAmpwYAAABe0lEQVRIie2VVVNDMRCFT1tqtMWhBQqlxd3d3d3d3d3Pb2d6gYEhubn0Gc7TJvN9M5vdhwD/AZzjA96I5lBC2nzfLwJri0qhkqTH/Hlybu8s0aQUrOkk96PfDyurJJmq7smbRvJYK817YZ5bBq84JHnhAnBk13j/poGQEeZyAZxqvG3dgAfySd4CeRq/vGHI4/KVvAEeSFoOwr0Z5rGg4Bl4yQ9mZf6Cjg6dfVTOvJOAAZzhS/eTzL66w/31uZ1076YocFf5+xxJup9yPkuHVY9fGKY0oy1yviO8YWkapE+PL9TjyVKZ0KbP094q8lEWhcBmUehS8UyNEoRGpUBxG71qIU4QHGrBEalQIwhJaiFZENrVwqAgxKiFOUGwmiKcEqaUQqwo9Kh4i7hpjNkUQoXIAzP6fE6iTEgY0RWKZDyQ26nDZ0/KBQTlfJ+0IS31smXUTevyQOzsT9xdHK/ggdqm5P4v2jORlADDOKvNVfOhsu6smKGPfwh/Pm+QxHaOdpL+4wAAAABJRU5ErkJggg=="); }
.specialty-symbol.skill { background-color: #60a5fa; background-image: url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAMAAABg3Am1AAABI1BMVEVMaXEAAAAQFiYAJCQAAAAQGCUPFycQGCUPGCYQGCcPFyYQFycQFyYQGCcPFyYQGCcRGiMQGCYAAD8PGCYVFSoPFycLFiwQGCcQGCcLFyIQGCYRESIQGCcQFyYTEycOGCcPFycQGCYRGCYQGCYPGSgQGCcPHx8QFycPFycQGCcQGCcPFiUQFicPFiYPGCcQGCgPGCYQGCcOFigOGSgMGCQQFycQGCYPGCYPFycPGSYPGCcPFycQFiYPFyYQGCcPGCYAAAASGCUQGCYQFyYPGCYPFyYQGCYPFycPFycOGCYZGTMQFycUFCgPFyYSGyQSEiQQGCcQFicQGCYPFycQGCkPFycPFycQFyYQFyYXFy4PGCcQGCYTEycQFicQFycQFygQGCchiYlBAAAAYHRSTlMAAi4HAV62PvT+Ie+s/XecHfoEkQz3F9zeFugPe+4aZyC/SN8y6RCvQfzIRHpk8T/lqkVGFU2dpeNwU+RP9b3yAynazZNC+8LVNQrPGeAcDohvipYf1reZywunvg1OymxEw9opAAAACXBIWXMAAAsTAAALEwEAmpwYAAABKUlEQVRIid3UV1fCQBAF4EESFLCAiL03bNh7b2Av2Avq/f+/whOImqznzM486n3+7tkkM1mif5zUrs6f7p+dqAqHQDHTIveFOAC0D0r91YXnAcx1yArLvgeSpYjAL1QeyM/RntWPrgY8kL6OWgorIQ/g+Jz1m6ZHE+sXO00fa2YL9aY/4Ofnmn7jkvW9PYafrmG9EzN8epL11Gf4uMv7/h2jMMX7yIBqAERrugHQrxHMWzw5jQ2hQl2trUFjI9pGakLbiGa0DXK3tI3hoWBj216grtyPb2sVFALfdzYh8US0VPVJfrkDman4rOCN/dx4fnydxLn3foa83Ce8A7rlnj4A3Co8PQAvklv4K89ZvNou1FDe8FQmTR5lC/Ed5126EFTNnXgh/mY+AdO1mA554T3oAAAAAElFTkSuQmCC"); }
.specialty-symbol.all { background-color: #f472b6; background-image: url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAMAAABg3Am1AAAB41BMVEVMaXEOFyYQFicAAAAQFycMGSYQGCYAAAAQGCcPFyYAKioQGCYAAAAAHx8PGCYPGCcQFyYcHBwPFycXFy4AAD8NGicOGCcQFycQFyYVFSoPGCcQGCcRGSoPGSUOGScPFyYPFycPGCYPFiUQFycQGCYPFycPFyYQGCcRESIQGCkTEycQFycQFycPGSUPGCcRFykRGCUPFiYPFycNFCkPGCYQFygQGCcPFycSGCUPFycSFigRFScPGCYQGCYPGSgQFiYQGCYRFyUPGCYPGCYPFyYPFyYQGCcPFycPFyYPFycQFycPGSYPGSgQGCUPFycPGCYPGiUQGCYQGCYSGCQRFigLFyIPHx8QGSUPFycPFyYPFycPFyYQGCcPGCYPFyYOGCcQFyYRFygQGCYQFycPGCYQGCYQFycPGCgQFyYQGCYPFyYNGigZGTMRFicTGSYQFycQFSUPGSgRGCYPFycPFycPFyYSGyQPGCYPGCYQGCYRFyUTEycQGCcQGCcPGCYRFicQFyYPGCYPGCcQGCcQFyYPFycQGCUQFyYPGCYQFycPFycOFyUPFycPGCYPGCYPGCcQFiYOFyYQGCcVFSoPGCYQGCgNFyUQFicPHi0PFiYQFycQGCYPGCYQGCcQFyYPGCcQGCcOjuN0AAAAoHRSTlMAV04D6hSdAf6gBvoCCMfR2AnBCwQnNPj5GFWcHmVH9bXnIk3b4yG9Dx8a741RVCtKQ2Al80z89inCODrmv2YuXEuGcuCEqMN3Yc9QMl5BpTB+6CpZFhA9QIOjl7vTwGesLPvKkrrrUu6eQhMKLSiuLzNp1aGkHIXlfVgNqcmRWqumh/251z7Zxo+VNsTU8vBPVtwMxT83bxFkmr6T3ezQQSWnrwAAAAlwSFlzAAALEwAACxMBAJqcGAAAAitJREFUSInllGV7E0EUhU9cm6ZprKVGhTrUlRoOxd3d3R0Kxd3d7k/lmZXszN1sm89wvmRyznuyk9n7DPCPqsJdXt47XFYgvW3nXNIV3+CbHa/aQ5Ja22fBfetknIiCrhn52nrGE/VXzMCfNzcva5cz33I9D0/eqBMfeJiPJxpwKrhEemnF+uWs0On0gEdET9wBwMsKdQDaS+yFx0TPi8QiwwoXAEzFmmyFtuyovnij8tWlAG5FXoZ5ITbfWIyohSua+Yru8kKXufii8K/naeY9ejDkdFpFvyQ+81Y3p4kanQpILczx7z8Z3g0iOsPB8JrLsR/fJ6L4+vO3oPtio9qxCV0joqVQ5TJ++M8wkBzrmPj8AcDA+Lt0AICfiEYU3DMnt4/sN9NMfxTfG/YlcYiIejxyweKJguO619tvGInUQfGhH5iuOuUsMwuE191jvT0S0lxDxerbSghvkM0IpS0+xbMhoJN7tMkquHn2DLjPvaA0spt5OIhoK/capL+wlodP0WzbUUgqbI2w8DZe2Apu+TU0svAmxji/MTcnQpNqeMeDUv7QSmUyAqvkLH4VwF6VL1YGA9huRcGQdgd3KHxktcoDy0z88AHDEROa02LOo8mcDr8YZ6FwyOJ32HigZYkR7hf3hCZXXHe85gWhqixhNOpPmla0qq1mt39lnmtMU3JR1qgcOWa7hvKrOdRnVI6euHgWhWhLZc1xbdvnuk6jUPm6a08VDON/0F/pDepsQGLVvwAAAABJRU5ErkJggg=="); }
.specialty-symbol.selected { box-shadow: 0 0 0 1px var(--on-accent); }
.specialty-text { min-width: 0; overflow-wrap: anywhere; }
</style>
