;; 행렬 × 벡터: y = W·x + b. W 는 [줄 m × 칸 n], 둘 다 4의 배수. 네 줄 × 네 칸씩 한꺼번에 곱해 더한다.
;; src/worlds/story/fast.ts 에 base64 로 들어 있다. 다시 만들기: npx -p wabt wat2wasm story_kernel.wat -o - | base64 -w0
(module
  (memory (export "m") 1)
  (func (export "mul") (param $w i32) (param $b i32) (param $m i32) (param $n i32) (param $x i32) (param $y i32)
    (local $i i32) (local $step i32) (local $p i32) (local $q i32) (local $r i32) (local $s i32) (local $v v128)
    (local $a0 v128) (local $a1 v128) (local $a2 v128) (local $a3 v128)
    (local.set $step (i32.shl (local.get $n) (i32.const 2)))
    (block $done
      (br_if $done (i32.eqz (local.get $m)))
      (loop $rows
        (local.set $p (local.get $w))
        (local.set $q (i32.add (local.get $p) (local.get $step)))
        (local.set $r (i32.add (local.get $q) (local.get $step)))
        (local.set $s (i32.add (local.get $r) (local.get $step)))
        (local.set $w (i32.add (local.get $s) (local.get $step)))
        (local.set $a0 (v128.const i32x4 0 0 0 0)) (local.set $a1 (v128.const i32x4 0 0 0 0))
        (local.set $a2 (v128.const i32x4 0 0 0 0)) (local.set $a3 (v128.const i32x4 0 0 0 0))
        (local.set $i (i32.const 0))
        (loop $cols
          (local.set $v (v128.load (i32.add (local.get $x) (local.get $i))))
          (local.set $a0 (f32x4.add (local.get $a0) (f32x4.mul (local.get $v) (v128.load (i32.add (local.get $p) (local.get $i))))))
          (local.set $a1 (f32x4.add (local.get $a1) (f32x4.mul (local.get $v) (v128.load (i32.add (local.get $q) (local.get $i))))))
          (local.set $a2 (f32x4.add (local.get $a2) (f32x4.mul (local.get $v) (v128.load (i32.add (local.get $r) (local.get $i))))))
          (local.set $a3 (f32x4.add (local.get $a3) (f32x4.mul (local.get $v) (v128.load (i32.add (local.get $s) (local.get $i))))))
          (br_if $cols (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 16))) (local.get $step))))
        ;; 네 줄의 합을 한 칸씩 모은다
        (local.set $v (i8x16.shuffle 0 1 2 3 16 17 18 19 4 5 6 7 20 21 22 23 (local.get $a0) (local.get $a1)))
        (local.set $a0 (i8x16.shuffle 8 9 10 11 24 25 26 27 12 13 14 15 28 29 30 31 (local.get $a0) (local.get $a1)))
        (local.set $a1 (i8x16.shuffle 0 1 2 3 16 17 18 19 4 5 6 7 20 21 22 23 (local.get $a2) (local.get $a3)))
        (local.set $a2 (i8x16.shuffle 8 9 10 11 24 25 26 27 12 13 14 15 28 29 30 31 (local.get $a2) (local.get $a3)))
        (local.set $v (f32x4.add (local.get $v) (local.get $a0)))
        (local.set $a1 (f32x4.add (local.get $a1) (local.get $a2)))
        (v128.store (local.get $y)
          (f32x4.add (v128.load (local.get $b))
            (f32x4.add
              (i8x16.shuffle 0 1 2 3 4 5 6 7 16 17 18 19 20 21 22 23 (local.get $v) (local.get $a1))
              (i8x16.shuffle 8 9 10 11 12 13 14 15 24 25 26 27 28 29 30 31 (local.get $v) (local.get $a1)))))
        (local.set $y (i32.add (local.get $y) (i32.const 16)))
        (local.set $b (i32.add (local.get $b) (i32.const 16)))
        (br_if $rows (local.tee $m (i32.sub (local.get $m) (i32.const 4))))))))
