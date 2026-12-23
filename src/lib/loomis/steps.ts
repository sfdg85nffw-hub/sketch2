export interface LessonStep {
  title: string
  draw: string
  mistake: string
}

export const STEPS: readonly LessonStep[] = [
  { title: 'Ball', draw: 'Draw a light, loose circle for the cranium. It is a ball, not a face: it stands for the skull above and behind the features.', mistake: 'making the ball the whole head. Leave room below it for the jaw.' },
  { title: 'Slice off the sides', draw: 'Heads are flat at the temples, so cut a slice off each side. The cut is an oval about two thirds of the ball’s height.', mistake: 'drawing a full circle in a three-quarter view. The more the side turns away, the narrower its oval.' },
  { title: 'Cross on the side plane', draw: 'Divide the oval with a cross. The line that runs front to back shows how far the head tips up or down.', mistake: 'keeping the cross level when the head is tilted. Set the tilt here, before any feature.' },
  { title: 'Brow line', draw: 'Carry the cross forward around the ball. That line is the brow, and it wraps like a rubber band.', mistake: 'drawing it straight across. It only looks straight when the brow is exactly at your eye level.' },
  { title: 'Center line', draw: 'Run a line down the middle of the face, over the front of the ball. It sets how far the head is turned.', mistake: 'putting it in the middle of the circle on a turned head. It sits toward the side the head faces, and it curves.' },
  { title: 'Mark thirds', draw: 'The top of the side oval gives the hairline and its bottom gives the base of the nose. Measure the same distance once more for the chin.', mistake: 'using equal thirds on a tilted head. They are equal on the head, and foreshortened on the page.' },
  { title: 'Drop the jaw', draw: 'Drop a line from the middle of the side plane to the corner of the jaw, then forward to the chin. Bring the cheek in from the brow.', mistake: 'hanging the jaw from the edge of the ball. It starts at the side plane, just in front of the ear.' },
  { title: 'Eyes, nose, mouth, ears', draw: 'Place the eye line a little under the brow, a wedge for the nose, and the mouth a third of the way from nose to chin. Ears fit between brow and nose base, behind the upright of the cross.', mistake: 'putting the eyes too high. They sit halfway down the whole head.' },
  { title: 'Main planes', draw: 'Turn the face into flat facets: forehead, sockets, sides of the nose, front and side of the cheek, muzzle, chin. Each takes one value.', mistake: 'shading feature by feature. Decide first which whole planes are in light and which are in shadow.' },
  { title: 'Neck and shoulders', draw: 'Set the neck behind the jaw, leaning forward, and let it widen into the shoulders. The muscle from behind the ear reaches the pit of the neck.', mistake: 'a straight post under the chin. The neck starts at the back of the skull and slopes forward.' },
]
